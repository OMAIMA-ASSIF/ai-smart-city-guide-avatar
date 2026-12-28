/**
 * Avatar3D (native) — same bundled avatar.glb, rig and animation controller as
 * the web renderer, drawn through expo-gl + expo-three.
 *
 * React Native cannot decode embedded GLB textures reliably, so (as in the
 * original implementation) materials fall back to per-mesh flat colours.
 */
import { Ionicons } from '@expo/vector-icons';
import { ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { Renderer } from 'expo-three';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Avatar3DProps } from '../types/avatar';
import { createAvatarController } from '../utils/avatarAnimation';
import { loadAvatarBuffer } from '../utils/avatarAsset';
import {
    addAvatarLights,
    createAvatarRig,
    disposeObject,
    frameAvatarCamera,
    type AvatarRig,
} from '../utils/avatarRig';

export type { Avatar3DProps } from '../types/avatar';

// Polyfills required by GLTFLoader inside React Native.
const globalScope = globalThis as unknown as Record<string, unknown>;
if (typeof document === 'undefined') {
    globalScope.document = {
        URL: '',
        createElement: () => ({ style: {}, getContext: () => null }),
        createElementNS: () => ({ style: {}, getContext: () => null }),
    };
}
if (typeof TextDecoder === 'undefined') {
    globalScope.TextDecoder = class {
        decode(arr: Uint8Array): string {
            return Array.from(arr)
                .map((c) => String.fromCharCode(c))
                .join('');
        }
    };
}
if (typeof createImageBitmap === 'undefined') {
    globalScope.createImageBitmap = async () => ({});
}

const MESH_COLORS: { pattern: string; color: number }[] = [
    { pattern: 'head', color: 0xdeb896 },
    { pattern: 'body', color: 0xdeb896 },
    { pattern: 'hair', color: 0x1a0f0a },
    { pattern: 'eye', color: 0xffffff },
    { pattern: 'teeth', color: 0xfffaf0 },
    { pattern: 'top', color: 0x3b82f6 },
    { pattern: 'bottom', color: 0x1e293b },
    { pattern: 'footwear', color: 0x0f172a },
    { pattern: 'glass', color: 0x374151 },
];

function applyFlatColors(model: THREE.Object3D): void {
    model.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = mesh.name.toLowerCase();
        const color = MESH_COLORS.find((entry) => name.includes(entry.pattern))?.color ?? 0xdeb896;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
            const standard = material as THREE.MeshStandardMaterial;
            if (!standard || !('color' in standard)) continue;
            standard.map = null;
            standard.normalMap = null;
            standard.roughnessMap = null;
            standard.metalnessMap = null;
            standard.aoMap = null;
            standard.color.setHex(color);
            standard.metalness = 0;
            standard.roughness = name.includes('hair') ? 0.9 : 0.6;
            standard.needsUpdate = true;
        }
    });
}

export default function Avatar3D({
    width = '100%',
    height = '100%',
    controller: externalController,
    interactionState,
    gesture,
    gestureEventId = null,
    mapSide,
    onReady,
    onError,
}: Avatar3DProps) {
    const ownController = useRef(createAvatarController({ mapSide }));
    const controllerRef = useRef(externalController ?? ownController.current);
    controllerRef.current = externalController ?? ownController.current;

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const frameRef = useRef<number | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const modelRef = useRef<THREE.Object3D | null>(null);
    const unmountedRef = useRef(false);

    useEffect(() => {
        if (externalController) return;
        if (interactionState) ownController.current.setInteractionState(interactionState);
    }, [externalController, interactionState]);

    useEffect(() => {
        if (externalController) return;
        if (mapSide) ownController.current.setMapSide(mapSide);
    }, [externalController, mapSide]);

    useEffect(() => {
        if (externalController || !gesture) return;
        ownController.current.trigger(gesture, gestureEventId);
    }, [externalController, gesture, gestureEventId]);

    const onContextCreate = useCallback(
        async (gl: ExpoWebGLRenderingContext) => {
            try {
                const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
                const renderer = new Renderer({ gl }) as unknown as THREE.WebGLRenderer;
                renderer.setSize(w, h);
                renderer.setPixelRatio(1);
                renderer.setClearColor(0x000000, 0);
                rendererRef.current = renderer;

                // Suppress GL calls expo-gl does not support.
                const originalPixelStorei = gl.pixelStorei?.bind(gl);
                if (originalPixelStorei) {
                    gl.pixelStorei = (pname: number, param: number) => {
                        if (pname === 3317 || pname === 3333) originalPixelStorei(pname, param);
                    };
                }

                const scene = new THREE.Scene();
                sceneRef.current = scene;
                addAvatarLights(scene);
                const camera = new THREE.PerspectiveCamera();
                frameAvatarCamera(camera, w / h);

                const buffer = await loadAvatarBuffer();
                const model = await new Promise<THREE.Object3D>((resolve, reject) => {
                    new GLTFLoader().parse(buffer.slice(0), '', (gltf) => resolve(gltf.scene), reject);
                });
                if (unmountedRef.current) {
                    disposeObject(model);
                    return;
                }
                applyFlatColors(model);
                scene.add(model);
                modelRef.current = model;
                const rig: AvatarRig = createAvatarRig(model);

                setLoading(false);
                onReady?.();

                let last = Date.now();
                const animate = () => {
                    frameRef.current = requestAnimationFrame(animate);
                    const now = Date.now();
                    const dt = (now - last) / 1000;
                    last = now;
                    rig.apply(controllerRef.current.update(dt));
                    renderer.render(scene, camera);
                    gl.endFrameEXP();
                };
                animate();
            } catch (err) {
                const e = err instanceof Error ? err : new Error(String(err));
                setError(e.message);
                setLoading(false);
                onError?.(e);
            }
        },
        [onReady, onError]
    );

    useEffect(() => {
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
            if (modelRef.current) {
                sceneRef.current?.remove(modelRef.current);
                disposeObject(modelRef.current);
                modelRef.current = null;
            }
            rendererRef.current?.dispose();
            rendererRef.current = null;
        };
    }, []);

    if (error) {
        return (
            <View style={{ width, height, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                <Ionicons name="person-circle-outline" size={56} color="#64748b" />
                <Text style={{ color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginTop: 8 }}>
                    3D guide unavailable
                </Text>
                <Text style={{ color: '#64748b', fontSize: 11, marginTop: 4, textAlign: 'center' }} numberOfLines={2}>
                    {error}
                </Text>
            </View>
        );
    }

    return (
        <View style={{ width, height, overflow: 'hidden' }}>
            <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
            {loading && (
                <View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    <ActivityIndicator size="small" color="#38bdf8" />
                    <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 10 }}>Loading your guide…</Text>
                </View>
            )}
        </View>
    );
}
