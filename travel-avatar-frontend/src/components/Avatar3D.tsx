/**
 * Avatar3D Component
 * 
 * Renders a 3D avatar using Three.js and expo-gl.
 * Loads Ready Player Me avatar from URL with per-mesh coloring.
 */

// Suppress expected texture loading errors in React Native
// These are non-critical - avatar displays with custom colors
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
    const message = String(args[0] || '');
    if (message.includes('GLTFLoader') && message.includes('texture')) return;
    if (message.includes('Creating blobs')) return;
    originalConsoleError.apply(console, args);
};

import { ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { Renderer } from 'expo-three';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// ============================================================================
// Types
// ============================================================================

interface Avatar3DProps {
    width?: number;
    height?: number;
    /** Custom colors for avatar parts (optional) */
    customColors?: Partial<AvatarColors>;
}

interface AvatarColors {
    skin: number;
    hair: number;
    eyes: number;
    teeth: number;
    shirt: number;
    pants: number;
    shoes: number;
    glasses: number;
}

// ============================================================================
// Constants
// ============================================================================

/** Default avatar colors - Ready Player Me style */
const DEFAULT_COLORS: AvatarColors = {
    skin: 0xDEB896,     // Warm skin tone
    hair: 0x1A0F0A,     // Deep brown
    eyes: 0xFFFFFF,     // White
    teeth: 0xFFFAF0,    // Off-white
    shirt: 0x3B82F6,    // Bright blue
    pants: 0x1E293B,    // Dark slate
    shoes: 0x0F172A,    // Near black
    glasses: 0x374151,  // Dark gray
};

/** Mesh name patterns to color mapping */
const MESH_COLOR_MAP: { pattern: string; colorKey: keyof AvatarColors }[] = [
    { pattern: 'head', colorKey: 'skin' },
    { pattern: 'body', colorKey: 'skin' },
    { pattern: 'hair', colorKey: 'hair' },
    { pattern: 'eyeleft', colorKey: 'eyes' },
    { pattern: 'eyeright', colorKey: 'eyes' },
    { pattern: 'teeth', colorKey: 'teeth' },
    { pattern: 'outfit_top', colorKey: 'shirt' },
    { pattern: 'shirt', colorKey: 'shirt' },
    { pattern: 'outfit_bottom', colorKey: 'pants' },
    { pattern: 'pant', colorKey: 'pants' },
    { pattern: 'footwear', colorKey: 'shoes' },
    { pattern: 'shoe', colorKey: 'shoes' },
    { pattern: 'glass', colorKey: 'glasses' },
];

// Ready Player Me avatar URL (with textureAtlas=none for separate meshes)
const AVATAR_URL = 'https://models.readyplayer.me/694aca32452afe2bbfac17f8.glb?preview=true&textureAtlas=none';

// ============================================================================
// Polyfills (required for React Native + Three.js)
// ============================================================================

// Document polyfill for GLTFLoader
if (typeof document === 'undefined') {
    (global as any).document = {
        URL: '',
        createElement: () => ({ style: {}, getContext: () => null }),
        createElementNS: () => ({ style: {}, getContext: () => null }),
    };
}

// TextDecoder polyfill
if (typeof TextDecoder === 'undefined') {
    (global as any).TextDecoder = class {
        decode(arr: Uint8Array): string {
            return Array.from(arr).map(c => String.fromCharCode(c)).join('');
        }
    };
}

// createImageBitmap polyfill (prevents blob errors)
if (typeof createImageBitmap === 'undefined') {
    (global as any).createImageBitmap = async () => ({});
}

// ============================================================================
// Component
// ============================================================================

export default function Avatar3D({
    width = 280,
    height = 350,
    customColors
}: Avatar3DProps) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Refs for Three.js objects (need manual cleanup)
    const requestRef = useRef<number | undefined>(undefined);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const avatarRef = useRef<THREE.Group | null>(null);

    // Merge custom colors with defaults
    const colors: AvatarColors = { ...DEFAULT_COLORS, ...customColors };

    /**
     * Get color for a mesh based on its name
     */
    const getColorForMesh = useCallback((meshName: string): number => {
        const lowerName = meshName.toLowerCase();

        for (const { pattern, colorKey } of MESH_COLOR_MAP) {
            if (lowerName.includes(pattern)) {
                return colors[colorKey];
            }
        }

        // Default to skin color for unknown meshes
        return colors.skin;
    }, [colors]);

    /**
     * Apply colors to avatar materials
     */
    const applyColorsToModel = useCallback((model: THREE.Group) => {
        model.traverse((child) => {
            if (!(child as THREE.Mesh).isMesh) return;

            const mesh = child as THREE.Mesh;
            const materials = Array.isArray(mesh.material)
                ? mesh.material
                : [mesh.material];

            const colorHex = getColorForMesh(mesh.name);

            materials.forEach((mat) => {
                if (!mat || !('color' in mat)) return;

                const material = mat as THREE.MeshStandardMaterial;

                // Clear texture maps (textures don't load in RN)
                material.map = null;
                material.normalMap = null;
                material.roughnessMap = null;
                material.metalnessMap = null;
                material.aoMap = null;

                // Apply color
                material.color.setHex(colorHex);

                // Material properties for quality
                material.metalness = 0.0;
                material.roughness = mesh.name.toLowerCase().includes('hair') ? 0.9 : 0.6;
                material.needsUpdate = true;
            });
        });
    }, [getColorForMesh]);

    /**
     * Setup 3D scene with proper lighting
     */
    const setupScene = useCallback((scene: THREE.Scene) => {
        // Hemisphere light - sky/ground ambient
        const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
        hemiLight.position.set(0, 20, 0);
        scene.add(hemiLight);

        // Main directional light - key light
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
        keyLight.position.set(2, 3, 4);
        scene.add(keyLight);

        // Fill light - softer, from opposite side
        const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
        fillLight.position.set(-2, 2, 2);
        scene.add(fillLight);

        // Rim light - accent from behind
        const rimLight = new THREE.DirectionalLight(0x0ea5e9, 0.5);
        rimLight.position.set(0, 1, -3);
        scene.add(rimLight);
    }, []);

    /**
     * Load avatar from Ready Player Me URL
     */
    const loadAvatar = useCallback(async (scene: THREE.Scene) => {
        try {
            console.log('Fetching avatar from:', AVATAR_URL);

            // Fetch avatar from URL
            const response = await fetch(AVATAR_URL);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const arrayBuffer = await response.arrayBuffer();

            // Parse GLB
            const loader = new GLTFLoader();

            return new Promise<THREE.Group>((resolve, reject) => {
                loader.parse(
                    arrayBuffer,
                    '',
                    (gltf: GLTF) => {
                        const model = gltf.scene;

                        // Apply colors
                        applyColorsToModel(model);

                        // Position and scale
                        model.scale.set(1.3, 1.3, 1.3);
                        model.position.set(0, -1.0, 0);
                        model.rotation.y = 0;

                        scene.add(model);
                        avatarRef.current = model;

                        resolve(model);
                    },
                    (err) => reject(err)
                );
            });
        } catch (err) {
            console.error('Avatar load error:', err);
            throw err;
        }
    }, [applyColorsToModel]);

    /**
     * WebGL context creation handler
     */
    const onContextCreate = useCallback(async (gl: ExpoWebGLRenderingContext) => {
        const { drawingBufferWidth, drawingBufferHeight } = gl;

        // Renderer setup
        const renderer = new Renderer({ gl }) as any;
        renderer.setSize(drawingBufferWidth, drawingBufferHeight);
        renderer.setPixelRatio(1);
        renderer.setClearColor(0x0f172a, 0);
        rendererRef.current = renderer;

        // Suppress unsupported WebGL calls
        const originalPixelStorei = gl.pixelStorei?.bind(gl);
        if (originalPixelStorei) {
            gl.pixelStorei = (pname: number, param: number) => {
                if (pname === 3317 || pname === 3333) {
                    originalPixelStorei(pname, param);
                }
            };
        }

        // Scene setup
        const scene = new THREE.Scene();
        sceneRef.current = scene;
        setupScene(scene);

        // Camera setup
        const camera = new THREE.PerspectiveCamera(
            45,
            drawingBufferWidth / drawingBufferHeight,
            0.1,
            1000
        );
        camera.position.set(0, 1.0, 4.5);
        camera.lookAt(0, 0.8, 0);

        // Load avatar
        try {
            await loadAvatar(scene);
            setLoading(false);
        } catch {
            setError('Erreur de chargement');
            setLoading(false);
            return;
        }

        // Animation loop
        const animate = () => {
            requestRef.current = requestAnimationFrame(animate);

            // Subtle idle animation
            if (avatarRef.current) {
                avatarRef.current.rotation.y = Math.sin(Date.now() * 0.001) * 0.1;
            }

            renderer.render(scene, camera);
            gl.endFrameEXP();
        };

        animate();
    }, [loadAvatar, setupScene]);

    /**
     * Cleanup on unmount
     */
    useEffect(() => {
        return () => {
            // Cancel animation
            if (requestRef.current) {
                cancelAnimationFrame(requestRef.current);
            }

            // Dispose Three.js objects
            if (avatarRef.current) {
                avatarRef.current.traverse((obj) => {
                    if ((obj as THREE.Mesh).isMesh) {
                        const mesh = obj as THREE.Mesh;
                        mesh.geometry?.dispose();

                        const materials = Array.isArray(mesh.material)
                            ? mesh.material
                            : [mesh.material];
                        materials.forEach(m => m?.dispose?.());
                    }
                });
            }

            sceneRef.current?.clear();
            rendererRef.current?.dispose();
        };
    }, []);

    // ========================================================================
    // Render
    // ========================================================================

    if (error) {
        return (
            <View style={[styles.container, { width, height }]}>
                <Text style={styles.errorText}>{error}</Text>
            </View>
        );
    }

    return (
        <View style={[styles.container, { width, height }]}>
            {loading && (
                <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color="#0ea5e9" />
                    <Text style={styles.loadingText}>Chargement...</Text>
                </View>
            )}
            <GLView style={styles.glView} onContextCreate={onContextCreate} />
        </View>
    );
}

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
    container: {
        overflow: 'hidden',
    },
    glView: {
        flex: 1,
    },
    loadingOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(30, 41, 59, 0.5)',
        borderRadius: 24,
        zIndex: 10,
    },
    loadingText: {
        color: '#94a3b8',
        marginTop: 12,
        fontSize: 14,
    },
    errorText: {
        color: '#ef4444',
        textAlign: 'center',
    },
});
