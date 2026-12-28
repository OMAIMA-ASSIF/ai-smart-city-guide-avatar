/**
 * WebRTCAvatarView Component
 * 
 * Displays the WebRTC-streamed HeyGen avatar.
 * Includes fallback UI for Expo Go where WebRTC is not available.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

import { useWebRTCAvatar } from '../hooks/useWebRTCAvatar';
import { ttsService } from '../services/ttsService';
import { useGuideStore } from '../stores/guideStore';
import { useThemeColors } from '../stores/themeStore';
import { WebRTCAvatarViewProps, WebRTCAvatarViewRef } from '../types/webrtc';
import { createWebAudioMonitor, type WebAudioMonitor } from '../utils/audioAnalyzer';
import { RTCView } from '../utils/webrtc';
import GuideAvatar from './GuideAvatar';

// Check if we're in a browser environment
const isBrowser = typeof window !== 'undefined';

// ============================================================================
// Web Video Component
// ============================================================================

interface WebVideoProps {
    stream: MediaStream | null;
}

function WebVideo({ stream }: WebVideoProps) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (mounted && videoRef.current && stream) {
            videoRef.current.srcObject = stream;
        }
    }, [stream, mounted]);

    if (!mounted || !isBrowser) {
        return (
            <View style={[styles.loadingContainer, { backgroundColor: 'transparent' }]}>
                <ActivityIndicator size="small" color="#0ea5e9" />
                <Text style={[styles.loadingText, { color: '#94a3b8' }]}>Initialisation...</Text>
            </View>
        );
    }

    return (
        <video
            ref={videoRef as any}
            autoPlay
            playsInline
            muted={true}
            style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: 24,
            }}
        />
    );
}

/** Single owner of remote WebRTC audio playback in BOTH 3D and Video modes (no duplicate audio). */
function WebAudioPlayer({
    stream,
    muted,
    onAutoplayBlocked,
    retrySignal,
}: {
    stream: MediaStream | null;
    muted: boolean;
    onAutoplayBlocked: (blocked: boolean) => void;
    retrySignal: number;
}) {
    const audioRef = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
        const el = audioRef.current;
        if (!el) return;
        el.muted = muted;
        if (!stream) {
            el.srcObject = null;
            onAutoplayBlocked(false);
            return;
        }
        el.srcObject = stream;
        void el
            .play()
            .then(() => {
                onAutoplayBlocked(false);
            })
            .catch((err: unknown) => {
                const name = (err as { name?: string })?.name;
                if (name === 'NotAllowedError') {
                    onAutoplayBlocked(true);
                }
            });
    }, [stream, muted, retrySignal, onAutoplayBlocked]);

    if (!isBrowser) return null;
    return <audio ref={audioRef} autoPlay style={{ display: 'none' }} />;
}

// ============================================================================
// Main Component with forwardRef
// ============================================================================

const WebRTCAvatarView = forwardRef<WebRTCAvatarViewRef, WebRTCAvatarViewProps>(
    function WebRTCAvatarView(
        {
            width = 280,
            height = 380,
            apiUrl,
            mapSide = 'right',
            onConnectionChange,
            onSpeakingChange,
            onMessagesChange,
        },
        ref
    ) {
        const { t, i18n } = useTranslation();
        const { colors, isDark } = useThemeColors();
        const avatarMode = useGuideStore((s) => s.avatarMode);
        const setAvatarMode = useGuideStore((s) => s.setAvatarMode);
        const isMuted = useGuideStore((s) => s.isMuted);
        const isAudioSpeaking = useGuideStore((s) => s.isAudioSpeaking);
        const sttInterim = useGuideStore((s) => s.sttInterim);
        const prevConnectionRef = useRef<string>('disconnected');
        const hasEmittedMessagesRef = useRef(false);
        const audioMonitorRef = useRef<WebAudioMonitor | null>(null);
        const [autoplayBlocked, setAutoplayBlocked] = useState(false);
        const [audioRetrySignal, setAudioRetrySignal] = useState(0);

        const {
            connectionState,
            remoteStream,
            remoteAudioStream,
            remoteVideoStream,
            isSpeaking,
            error,
            connect,
            disconnect,
            isSupported,
            isMockMode,
            sendImage,
            sendMessage,
            sendPreferences,
            sendStepControl,
            messages,
        } = useWebRTCAvatar(apiUrl, i18n.language);

        // Keep Web Audio lip-sync monitor tied to the remote audio stream lifecycle
        useEffect(() => {
            if (Platform.OS !== 'web' || !remoteAudioStream || isMuted) {
                audioMonitorRef.current?.dispose();
                audioMonitorRef.current = null;
                return;
            }
            const monitor = createWebAudioMonitor(remoteAudioStream);
            audioMonitorRef.current = monitor;
            return () => {
                monitor.dispose();
                if (audioMonitorRef.current === monitor) {
                    audioMonitorRef.current = null;
                }
            };
        }, [remoteAudioStream, isMuted]);

        // Keep browser TTS fallback mute state synced
        useEffect(() => {
            ttsService.setMuted(isMuted);
        }, [isMuted]);

        const handleEnableAudio = () => {
            setAudioRetrySignal((n) => n + 1);
            void audioMonitorRef.current?.resume();
        };

        // Expose methods to parent via ref
        useImperativeHandle(ref, () => ({
            connect,
            disconnect,
            sendImage,
            sendMessage,
            sendPreferences,
            sendStepControl,
            connectionState,
            isSupported,
        }), [connect, disconnect, sendImage, sendMessage, sendPreferences, sendStepControl, connectionState, isSupported]);

        // Notify parent of state changes & wave once on fresh WebRTC connection
        useEffect(() => {
            if (prevConnectionRef.current !== 'connected' && connectionState === 'connected') {
                useGuideStore.getState().setAvatarGesture('wave');
            }
            prevConnectionRef.current = connectionState;
            onConnectionChange?.(connectionState);
        }, [connectionState, onConnectionChange]);

        useEffect(() => {
            onSpeakingChange?.(isSpeaking);
        }, [isSpeaking, onSpeakingChange]);

        useEffect(() => {
            if (messages.length > 0) {
                hasEmittedMessagesRef.current = true;
                onMessagesChange?.(messages);
            } else if (hasEmittedMessagesRef.current) {
                hasEmittedMessagesRef.current = false;
                onMessagesChange?.([]);
            }
        }, [messages, onMessagesChange]);

        // --------------------------------------------------------------------------
        // Render Video based on platform
        // --------------------------------------------------------------------------

        const renderVideo = () => {
            // In mock mode, show a connected placeholder instead of waiting for stream
            if (isMockMode) {
                return (
                    <View style={styles.mockContainer}>
                        <Ionicons name="hardware-chip-outline" size={64} color="#10b981" style={{ marginBottom: 16 }} />
                        <Text style={styles.mockTitle}>{t('avatar.connected')}</Text>
                        <Text style={styles.mockSubtext}>
                            {t('avatar.demoModeActive')}
                        </Text>
                        <View style={styles.mockStatusBadge}>
                            <View style={styles.mockStatusDot} />
                            <Text style={styles.mockStatusText}>{t('avatar.readyListening')}</Text>
                        </View>
                    </View>
                );
            }

            if (!remoteStream) {
                return (
                    <View style={[styles.loadingContainer, { backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)' }]}>
                        <ActivityIndicator size="small" color={colors.accent.primary} />
                        <Text style={[styles.loadingText, { color: colors.text.muted }]}>{t('avatar.loadingStream')}</Text>
                    </View>
                );
            }

            if (Platform.OS === 'web') {
                return <WebVideo stream={remoteStream} />;
            }

            // Native platforms use RTCView
            if (RTCView) {
                const NativeRTCView = RTCView as any;
                return (
                    <NativeRTCView
                        streamURL={(remoteStream as any).toURL?.() || ''}
                        style={styles.videoView}
                        objectFit="cover"
                        mirror={false}
                    />
                );
            }

            return (
                <View style={styles.loadingContainer}>
                    <Text style={styles.errorText}>RTCView non disponible</Text>
                </View>
            );
        };

        // Determine whether to show Tavus video stream or the local 3D guide avatar
        const hasLiveVideo =
            isSupported &&
            connectionState === 'connected' &&
            !isMockMode &&
            Boolean(remoteVideoStream);
        const showVideoStream = hasLiveVideo && avatarMode === 'video';
        const showSpeaking = isAudioSpeaking || isSpeaking;

        return (
            <View
                style={[
                    styles.container,
                    {
                        width,
                        height,
                        backgroundColor: isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(255, 255, 255, 0.5)',
                    },
                ]}
            >
                {showVideoStream ? (
                    renderVideo()
                ) : (
                    <GuideAvatar width="100%" height="100%" mapSide={mapSide} />
                )}

                {Platform.OS === 'web' && (
                    <WebAudioPlayer
                        stream={remoteAudioStream}
                        muted={isMuted}
                        onAutoplayBlocked={setAutoplayBlocked}
                        retrySignal={audioRetrySignal}
                    />
                )}

                {autoplayBlocked && remoteAudioStream && (
                    <TouchableOpacity
                        onPress={handleEnableAudio}
                        activeOpacity={0.85}
                        style={{
                            position: 'absolute',
                            top: 12,
                            right: hasLiveVideo ? 72 : 12,
                            zIndex: 25,
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 999,
                            backgroundColor: 'rgba(245, 158, 11, 0.92)',
                        }}
                    >
                        <Ionicons name="volume-high" size={14} color="#0f172a" style={{ marginRight: 5 }} />
                        <Text style={{ color: '#0f172a', fontSize: 11, fontWeight: '700' }}>
                            {t('avatar.enableAudio', 'Enable audio')}
                        </Text>
                    </TouchableOpacity>
                )}

                {hasLiveVideo && (
                    <TouchableOpacity
                        onPress={() => setAvatarMode(avatarMode === '3d' ? 'video' : '3d')}
                        activeOpacity={0.8}
                        style={{
                            position: 'absolute',
                            top: 12,
                            right: 12,
                            zIndex: 20,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 999,
                            backgroundColor: 'rgba(15, 23, 42, 0.82)',
                            borderWidth: 1,
                            borderColor: 'rgba(56, 189, 248, 0.4)',
                        }}
                    >
                        <Text style={{ color: '#e0f2fe', fontSize: 11, fontWeight: '700' }}>
                            {avatarMode === '3d'
                                ? t('avatar.modeVideo', 'Video')
                                : t('avatar.mode3d', '3D')}
                        </Text>
                    </TouchableOpacity>
                )}

                {connectionState === 'connecting' && (
                    <View
                        style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            backgroundColor: 'rgba(2, 6, 23, 0.55)',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <ActivityIndicator size="large" color={colors.accent.primary} />
                        <Text style={[styles.loadingText, { color: '#e2e8f0' }]}>
                            {t('avatar.connecting')}
                        </Text>
                    </View>
                )}

                {error && connectionState === 'failed' && (
                    <View
                        style={{
                            position: 'absolute',
                            left: 16,
                            right: 16,
                            bottom: 16,
                            borderRadius: 16,
                            padding: 12,
                            backgroundColor: 'rgba(15, 23, 42, 0.92)',
                            borderWidth: 1,
                            borderColor: 'rgba(239, 68, 68, 0.4)',
                            alignItems: 'center',
                        }}
                    >
                        <Text style={[styles.errorText, { color: colors.status.error, marginBottom: 8 }]}>
                            {error}
                        </Text>
                        <TouchableOpacity
                            style={[styles.retryButton, { backgroundColor: colors.accent.primary }]}
                            onPress={() => void connect()}
                            activeOpacity={0.8}
                        >
                            <Text style={styles.retryButtonText}>{t('avatar.retry')}</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {sttInterim.trim().length > 0 && (
                    <View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            bottom: showSpeaking ? 56 : 16,
                            left: 16,
                            right: 16,
                            backgroundColor: 'rgba(15, 23, 42, 0.86)',
                            borderWidth: 1,
                            borderColor: 'rgba(56, 189, 248, 0.35)',
                            paddingVertical: 6,
                            paddingHorizontal: 12,
                            borderRadius: 14,
                        }}
                    >
                        <Text
                            style={{ color: '#e0f2fe', fontSize: 12, textAlign: 'center' }}
                            numberOfLines={2}
                        >
                            {sttInterim.trim()}
                        </Text>
                    </View>
                )}

                {showSpeaking && (
                    <View style={styles.speakingIndicator}>
                        <Ionicons name="volume-high" size={16} color="white" style={{ marginRight: 6 }} />
                        <Text style={styles.speakingText}>{t('avatar.assistantSpeaking')}</Text>
                    </View>
                )}
            </View>
        );
    }
);

export default WebRTCAvatarView;

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
    container: {
        borderRadius: 24,
        overflow: 'hidden',
        backgroundColor: 'rgba(30, 41, 59, 0.8)',
    },
    videoView: {
        flex: 1,
        borderRadius: 24,
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(30, 41, 59, 0.5)',
    },
    loadingText: {
        color: '#94a3b8',
        marginTop: 12,
        fontSize: 14,
    },
    errorContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    errorText: {
        color: '#ef4444',
        textAlign: 'center',
        fontSize: 14,
        marginBottom: 16,
    },
    retryButton: {
        backgroundColor: '#0ea5e9',
        paddingHorizontal: 24,
        paddingVertical: 12,
        borderRadius: 12,
    },
    retryButtonText: {
        color: 'white',
        fontWeight: '600',
        fontSize: 14,
    },
    placeholderContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    placeholderText: {
        color: '#e2e8f0',
        fontSize: 20,
        fontWeight: '600',
        marginBottom: 8,
    },
    placeholderSubtext: {
        color: '#64748b',
        fontSize: 14,
        textAlign: 'center',
    },
    speakingIndicator: {
        position: 'absolute',
        bottom: 16,
        left: 16,
        right: 16,
        backgroundColor: 'rgba(16, 185, 129, 0.9)',
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 20,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    speakingText: {
        color: 'white',
        fontWeight: '600',
        fontSize: 14,
    },
    // Unsupported state (Expo Go)
    unsupportedContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
        backgroundColor: 'rgba(30, 41, 59, 0.9)',
    },
    unsupportedTitle: {
        color: '#fbbf24',
        fontSize: 18,
        fontWeight: '700',
        marginBottom: 8,
    },
    unsupportedText: {
        color: '#94a3b8',
        fontSize: 14,
        textAlign: 'center',
        marginBottom: 4,
    },
    unsupportedSubtext: {
        color: '#64748b',
        fontSize: 12,
        textAlign: 'center',
    },
    // Mock mode styles
    mockContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
    },
    mockTitle: {
        color: '#10b981',
        fontSize: 20,
        fontWeight: '700',
        marginBottom: 8,
    },
    mockSubtext: {
        color: '#6ee7b7',
        fontSize: 14,
        textAlign: 'center',
        marginBottom: 16,
    },
    mockStatusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(16, 185, 129, 0.2)',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 20,
    },
    mockStatusDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#10b981',
        marginRight: 8,
    },
    mockStatusText: {
        color: '#10b981',
        fontSize: 14,
        fontWeight: '600',
    },
});
