import React, { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import Avatar3D from './Avatar3D';
import { useGuideStore, type AvatarInteractionState } from '../stores/guideStore';
import type { Gesture } from '../types/messages';
import {
    createAvatarController,
    type AvatarDebugSnapshot,
    type MapSide,
} from '../utils/avatarAnimation';

export interface GuideAvatarProps {
    width?: number | `${number}%`;
    height?: number | `${number}%`;
    mapSide?: MapSide;
    showStatusBadge?: boolean;
}

const STATE_LABELS: Record<AvatarInteractionState, { label: string; color: string }> = {
    idle: { label: 'Ready', color: '#94a3b8' },
    listening: { label: 'Listening', color: '#38bdf8' },
    thinking: { label: 'Thinking', color: '#a78bfa' },
    speaking: { label: 'Speaking', color: '#34d399' },
    guiding: { label: 'Guiding', color: '#fbbf24' },
};

interface AvatarDebugHandle {
    trigger: (gesture: Gesture, eventId?: string | null) => boolean;
    setState: (state: AvatarInteractionState) => void;
    setMapSide: (side: MapSide) => void;
    snapshot: () => AvatarDebugSnapshot;
}

declare global {
    interface Window {
        __M4_AVATAR_DEBUG__?: AvatarDebugHandle;
    }
}

export default function GuideAvatar({
    width = '100%',
    height = '100%',
    mapSide = 'right',
    showStatusBadge = true,
}: GuideAvatarProps) {
    const controllerRef = useRef(createAvatarController({ mapSide }));
    const avatarInteractionState = useGuideStore((s) => s.avatarInteractionState);
    const avatarGesture = useGuideStore((s) => s.avatarGesture);
    const avatarGestureEventId = useGuideStore((s) => s.avatarGestureEventId);

    useEffect(() => {
        controllerRef.current.setMapSide(mapSide);
    }, [mapSide]);

    useEffect(() => {
        controllerRef.current.setInteractionState(avatarInteractionState);
    }, [avatarInteractionState]);

    useEffect(() => {
        controllerRef.current.trigger(avatarGesture, avatarGestureEventId);
    }, [avatarGesture, avatarGestureEventId]);

    // Development-only diagnostic hook for automated visual checks (never alters normal UI)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const enabled =
            (typeof __DEV__ !== 'undefined' && __DEV__) ||
            window.location.search.includes('avatarDebug=1');
        if (!enabled) return;

        const handle: AvatarDebugHandle = {
            trigger: (gesture, eventId = null) => controllerRef.current.trigger(gesture, eventId),
            setState: (state) => controllerRef.current.setInteractionState(state),
            setMapSide: (side) => controllerRef.current.setMapSide(side),
            snapshot: () => controllerRef.current.getDebugSnapshot(),
        };
        window.__M4_AVATAR_DEBUG__ = handle;

        return () => {
            if (window.__M4_AVATAR_DEBUG__ === handle) {
                delete window.__M4_AVATAR_DEBUG__;
            }
        };
    }, []);

    const badge = STATE_LABELS[avatarInteractionState];

    return (
        <View style={{ width, height, position: 'relative', overflow: 'hidden' }}>
            <Avatar3D
                controller={controllerRef.current}
                width="100%"
                height="100%"
                mapSide={mapSide}
            />
            {showStatusBadge && (
                <View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        top: 12,
                        left: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: 'rgba(15, 23, 42, 0.78)',
                        borderWidth: 1,
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                    }}
                >
                    <View
                        style={{
                            width: 7,
                            height: 7,
                            borderRadius: 4,
                            backgroundColor: badge.color,
                            marginRight: 6,
                        }}
                    />
                    <Text style={{ color: '#e2e8f0', fontSize: 11, fontWeight: '600' }}>
                        {badge.label}
                    </Text>
                </View>
            )}
        </View>
    );
}
