/**
 * Avatar3D (web) — renders the bundled assets/avatar.glb with a plain Three.js
 * WebGLRenderer on a <canvas>. No external avatar service is contacted.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Avatar3DProps } from '../types/avatar';
import { createAvatarController } from '../utils/avatarAnimation';
import { loadAvatarBuffer } from '../utils/avatarAsset';
import { getActiveSpeechLevel } from '../utils/speechChannel';
import {
    addAvatarLights,
    createAvatarRig,
    disposeObject,
    frameAvatarCamera,
    type AvatarRig,
} from '../utils/avatarRig';

type LoadState = 'loading' | 'ready' | 'error';

export type { Avatar3DProps } from '../types/avatar';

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
    const containerRef = useRef<HTMLDivElement | null>(null);
    const ownController = useRef(createAvatarController({ mapSide }));
    const controllerRef = useRef(externalController ?? ownController.current);
    const callbacksRef = useRef({ onReady, onError });
    const [state, setState] = useState<LoadState>('loading');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    controllerRef.current = externalController ?? ownController.current;
    callbacksRef.current = { onReady, onError };

    // Props -> controller (only meaningful when this component owns the controller)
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

    useEffect(() => {
        const container = containerRef.current;
        if (!container || typeof window === 'undefined') return;

        let disposed = false;
        let frameId = 0;
        let renderer: THREE.WebGLRenderer | null = null;
        let model: THREE.Object3D | null = null;
        let rig: AvatarRig | null = null;
        let resizeObserver: ResizeObserver | null = null;

        const fail = (error: unknown) => {
            if (disposed) return;
            const err = error instanceof Error ? error : new Error(String(error));
            setErrorMessage(err.message);
            setState('error');
            callbacksRef.current.onError?.(err);
        };

        try {
            renderer = new THREE.WebGLRenderer({
                antialias: true,
                alpha: true,
                powerPreference: 'high-performance',
            });
        } catch (error) {
            fail(error);
            return;
        }

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera();
        addAvatarLights(scene);

        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        const canvas = renderer.domElement;
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        canvas.setAttribute('data-testid', 'avatar-canvas');
        container.appendChild(canvas);

        const resize = () => {
            if (!renderer) return;
            const w = Math.max(1, container.clientWidth);
            const h = Math.max(1, container.clientHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(w, h, false);
            frameAvatarCamera(camera, w / h);
        };
        resize();
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(container);

        let last = performance.now();
        const tick = (now: number) => {
            frameId = requestAnimationFrame(tick);
            const dt = (now - last) / 1000;
            last = now;
            if (rig && renderer) {
                const level = getActiveSpeechLevel();
                controllerRef.current.setSpeechLevel(level > 0 ? level : null);
                rig.apply(controllerRef.current.update(dt));
            }
            renderer?.render(scene, camera);
        };

        loadAvatarBuffer()
            .then(
                (buffer) =>
                    new Promise<THREE.Object3D>((resolve, reject) => {
                        new GLTFLoader().parse(buffer.slice(0), '', (gltf) => resolve(gltf.scene), reject);
                    })
            )
            .then((scene3d) => {
                if (disposed) {
                    disposeObject(scene3d);
                    return;
                }
                model = scene3d;
                scene.add(model);
                rig = createAvatarRig(model);
                setState('ready');
                callbacksRef.current.onReady?.();
            })
            .catch(fail);

        frameId = requestAnimationFrame(tick);

        return () => {
            disposed = true;
            cancelAnimationFrame(frameId);
            resizeObserver?.disconnect();
            rig?.resetToRest();
            if (model) {
                scene.remove(model);
                disposeObject(model);
            }
            if (renderer) {
                renderer.dispose();
                renderer.forceContextLoss();
                renderer.domElement.remove();
                renderer = null;
            }
            rig = null;
            model = null;
        };
    }, []);

    return (
        <View style={{ width, height, position: 'relative', overflow: 'hidden' }}>
            <div
                ref={containerRef as React.RefObject<HTMLDivElement>}
                style={{ position: 'absolute', inset: 0 }}
                data-avatar-state={state}
            />
            {state === 'loading' && (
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
            {state === 'error' && (
                <View
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 16,
                    }}
                >
                    <Ionicons name="person-circle-outline" size={56} color="#64748b" />
                    <Text style={{ color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginTop: 8 }}>
                        3D guide unavailable
                    </Text>
                    <Text
                        style={{ color: '#64748b', fontSize: 11, marginTop: 4, textAlign: 'center' }}
                        numberOfLines={2}
                    >
                        {errorMessage ?? 'WebGL is not supported on this device.'}
                    </Text>
                </View>
            )}
        </View>
    );
}
