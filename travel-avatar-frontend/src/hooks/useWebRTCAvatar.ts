/**
 * useWebRTCAvatar Hook
 * 
 * Custom hook for managing WebRTC avatar connection state.
 * Includes fallback for Expo Go where WebRTC is not available.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ttsService } from '../services/ttsService';
import { WebRTCService } from '../services/webrtcService';
import { useAuthStore } from '../stores/authStore';
import { useGuideStore } from '../stores/guideStore';
import type { Preferences, SourceItem } from '../types/messages';
import {
    UseWebRTCAvatarReturn,
    WebRTCConnectionState
} from '../types/webrtc';
import {
    attachSourcesToMessages,
    filterValidSources,
    type ChatMessage,
} from '../utils/chatMessages';
import { resetSpeechChannel } from '../utils/speechChannel';
import { getMediaDevices, isWebRTCAvailable } from '../utils/webrtc';
import { dispatchServerMessage } from '../utils/webrtcMessageHandler';
import type { StepControlAction } from '../utils/webrtcMessages';

// Check if we're in a browser environment (not SSR)
const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

// ============================================================================
// Hook Implementation
// ============================================================================

export function useWebRTCAvatar(apiUrl?: string, language: string = 'en'): UseWebRTCAvatarReturn & {
    isSupported: boolean;
    isMockMode: boolean;
    sendImage: (base64: string, imageId?: string) => Promise<string | undefined>;
    sendPreferences: (preferences: Preferences) => Promise<boolean>;
    sendStepControl: (action: StepControlAction, index?: number) => Promise<boolean>;
} {
    // State
    const [connectionState, setConnectionState] = useState<WebRTCConnectionState>('disconnected');
    const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
    const [remoteAudioStream, setRemoteAudioStream] = useState<MediaStream | null>(null);
    const [remoteVideoStream, setRemoteVideoStream] = useState<MediaStream | null>(null);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isMockMode, setIsMockMode] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>([]);

    // Refs
    const serviceRef = useRef<WebRTCService | null>(null);
    const localStreamRef = useRef<MediaStream | null>(null);

    // Check if WebRTC is supported
    const isSupported = isWebRTCAvailable;

    // --------------------------------------------------------------------------
    // Cleanup Function
    // --------------------------------------------------------------------------

    const cleanup = useCallback(() => {
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track: MediaStreamTrack) => track.stop());
            localStreamRef.current = null;
        }

        if (serviceRef.current) {
            serviceRef.current.cleanup();
            serviceRef.current = null;
        }

        setRemoteStream(null);
        setRemoteAudioStream(null);
        setRemoteVideoStream(null);
        setIsSpeaking(false);
        setConnectionState('disconnected');
        setMessages([]);
        ttsService.stop();
        resetSpeechChannel();
        useGuideStore.getState().resetSession();
    }, []);

    // --------------------------------------------------------------------------
    // Connect Function
    // --------------------------------------------------------------------------

    const connect = useCallback(async (languageOverride?: string) => {
        const effectiveLanguage = languageOverride || language;
        // Don't attempt connection if WebRTC is not supported (Expo Go), default to mock mode
        if (!isSupported) {
            console.log('WebRTC not supported in this environment, switching to Mock Mode');
            setIsMockMode(true);
            setConnectionState('connected');
            setIsSpeaking(false);
            // Add a welcome message in mock mode
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'assistant',
                content: 'Mode Démo activé (WebRTC non supporté).',
                timestamp: new Date(),
                isComplete: true
            }]);
            return;
        }

        // Guard against SSR
        if (Platform.OS === 'web' && !isBrowser) {
            setError('WebRTC non disponible côté serveur');
            return;
        }

        try {
            setError(null);
            setConnectionState('connecting');
            // Stop any local fallback TTS before starting a live WebRTC session.
            ttsService.stop();

            // Request microphone permission
            let audioTrack: MediaStreamTrack | undefined;
            try {
                const mediaDevicesApi = getMediaDevices();
                if (mediaDevicesApi) {
                    const stream = await mediaDevicesApi.getUserMedia({ audio: true });
                    localStreamRef.current = stream;
                    audioTrack = stream.getAudioTracks()[0];
                }
            } catch (mediaError) {
                console.warn('Microphone access denied:', mediaError);
            }

            // Create WebRTC service
            serviceRef.current = new WebRTCService(apiUrl);

            // Setup Message Handler - exactly like reference implementation
            // Using closure pattern with buffers like index_heygen_webrtc.html
            let sttBuffer = "";
            let llmBuffer = "";
            let currentUserMsgId: string | null = null;
            let currentAssistantMsgId: string | null = null;
            let lastAssistantMsgId: string | null = null;
            let pendingSources: { answerId: string; items: SourceItem[] } | null = null;

            serviceRef.current.onMessage((data) => {
                // Dispatch all contract events into shared guide state (safe on unknown/malformed payloads)
                dispatchServerMessage(data, useGuideStore.getState());

                switch (data?.type) {
                    case "sources": {
                        const validItems = filterValidSources(data.items);
                        if (validItems.length === 0) break;
                        const answerId = typeof data.answer_id === "string" ? data.answer_id : "";
                        if (currentAssistantMsgId) {
                            const targetId = currentAssistantMsgId;
                            setMessages((prev) =>
                                attachSourcesToMessages(prev, targetId, answerId, validItems)
                            );
                        } else if (currentUserMsgId) {
                            pendingSources = { answerId, items: validItems };
                        } else if (lastAssistantMsgId) {
                            const targetId = lastAssistantMsgId;
                            setMessages((prev) =>
                                attachSourcesToMessages(prev, targetId, answerId, validItems)
                            );
                        }
                        break;
                    }

                    case "geocode_data":
                        console.log("🗺️ Locations:", data.locations);
                        setMessages(prev => [...prev, {
                            id: Date.now().toString(),
                            role: 'assistant',
                            content: 'Voici quelques lieux intéressants:',
                            timestamp: new Date(),
                            isComplete: true,
                            locations: data.locations || []
                        }]);
                        break;

                    case "stt_final":
                        // Accumulate STT text like reference
                        sttBuffer += data.text + " ";
                        // console.log('👤 STT Final - Buffer:', sttBuffer);

                        if (!currentUserMsgId) {
                            // Create new user message
                            const newId = Date.now().toString();
                            currentUserMsgId = newId;
                            setMessages(prev => [...prev, {
                                id: newId,
                                role: 'user',
                                content: sttBuffer.trim(),
                                timestamp: new Date()
                            }]);
                        } else {
                            // Update existing user message
                            setMessages(prev => prev.map(msg =>
                                msg.id === currentUserMsgId
                                    ? { ...msg, content: sttBuffer.trim() }
                                    : msg
                            ));
                        }
                        break;

                    case "llm_chunk":
                        // Accumulate LLM chunks like reference
                        llmBuffer += data.text;
                        // console.log('🤖 LLM Chunk - Buffer length:', llmBuffer.length);

                        if (!currentAssistantMsgId) {
                            // Create new assistant message (attach any ToolMessage sources received first)
                            const newId = Date.now().toString();
                            currentAssistantMsgId = newId;
                            const attached = pendingSources;
                            pendingSources = null;
                            setMessages(prev => [...prev, {
                                id: newId,
                                role: 'assistant',
                                content: llmBuffer,
                                isComplete: false,
                                timestamp: new Date(),
                                ...(attached ? { answerId: attached.answerId, sources: attached.items } : {}),
                            }]);
                        } else {
                            // Update existing assistant message
                            setMessages(prev => prev.map(msg =>
                                msg.id === currentAssistantMsgId
                                    ? { ...msg, content: llmBuffer }
                                    : msg
                            ));
                        }
                        break;

                    case "llm_complete":
                        // console.log('✅ LLM Complete');
                        // Mark assistant message as complete
                        if (currentAssistantMsgId) {
                            const finishedId = currentAssistantMsgId;
                            setMessages(prev => prev.map(msg =>
                                msg.id === finishedId
                                    ? { ...msg, content: llmBuffer, isComplete: true }
                                    : msg
                            ));
                            lastAssistantMsgId = finishedId;
                        }

                        // Reset buffers like reference
                        sttBuffer = "";
                        llmBuffer = "";
                        currentUserMsgId = null;
                        currentAssistantMsgId = null;
                        pendingSources = null;
                        break;

                    default:
                        break;
                }
            });

            // Create peer connection
            await serviceRef.current.createConnection(audioTrack as any);

            // Handle incoming tracks separately for audio (lip-sync + single audio owner) and video (Tavus)
            serviceRef.current.onTrack((event: RTCTrackEvent) => {
                const stream =
                    event.streams?.[0] ??
                    (typeof MediaStream !== 'undefined' ? new MediaStream([event.track]) : null);

                if (event.track.kind === 'video') {
                    setRemoteVideoStream(stream);
                    setRemoteStream(stream);
                    event.track.onended = () => {
                        setRemoteVideoStream(null);
                    };
                } else if (event.track.kind === 'audio') {
                    ttsService.stop();
                    setRemoteAudioStream(stream);
                    setRemoteStream((prev) => prev ?? stream);
                    event.track.onended = () => {
                        setRemoteAudioStream(null);
                        setIsSpeaking(false);
                    };
                }
            });

            // Handle connection state changes
            serviceRef.current.onConnectionStateChange((state: string) => {
                const connectionState = state as RTCPeerConnectionState;
                switch (connectionState) {
                    case 'connected':
                        setConnectionState('connected');
                        break;
                    case 'disconnected':
                    case 'closed':
                        setConnectionState('disconnected');
                        break;
                    case 'failed':
                        setConnectionState('failed');
                        setError('La connexion a échoué');
                        break;
                }
            });

            // Negotiate connection using authenticated user id as participant_id when available
            const participantId = useAuthStore.getState().user?.id || 'default';
            await serviceRef.current.negotiate(effectiveLanguage, participantId);

        } catch (err) {
            console.error('WebRTC connection error:', err);
            setError(err instanceof Error ? err.message : 'Erreur de connexion');
            setConnectionState('failed');
            cleanup();
        }
    }, [apiUrl, cleanup, isSupported, language]);

    // --------------------------------------------------------------------------
    // Disconnect Function
    // --------------------------------------------------------------------------

    const disconnect = useCallback(() => {
        cleanup();
    }, [cleanup]);

    // --------------------------------------------------------------------------
    // Send Image Function
    // --------------------------------------------------------------------------

    const sendImage = useCallback(async (base64: string, imageId?: string) => {
        if (serviceRef.current) {
            const sentImageId = await serviceRef.current.sendImage(base64, imageId);

            // Add visual feedback
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'user',
                content: '📸 Image sent to avatar',
                timestamp: new Date(),
                isComplete: true
            }]);
            return sentImageId;
        } else {
            console.warn('Cannot send image: WebRTC service not initialized');
            return undefined;
        }
    }, []);

    // --------------------------------------------------------------------------
    // Send Preferences & Step Control Functions
    // --------------------------------------------------------------------------

    const sendPreferences = useCallback(async (preferences: Preferences) => {
        useGuideStore.getState().setPreferences(preferences);
        if (serviceRef.current) {
            return await serviceRef.current.sendPreferences(preferences);
        }
        console.warn('Cannot send preferences: WebRTC service not initialized');
        return false;
    }, []);

    const sendStepControl = useCallback(async (action: StepControlAction, index?: number) => {
        if (serviceRef.current) {
            return await serviceRef.current.sendStepControl(action, index);
        }
        console.warn('Cannot send step_control: WebRTC service not initialized');
        return false;
    }, []);

    // --------------------------------------------------------------------------
    // Send Message Function
    // --------------------------------------------------------------------------

    const sendMessage = useCallback(async (text: string) => {
        if (serviceRef.current) {
            await serviceRef.current.sendMessage(text);
        } else {
            console.warn('Cannot send message: WebRTC service not initialized');
        }
    }, []);

    // --------------------------------------------------------------------------
    // Cleanup on Unmount
    // --------------------------------------------------------------------------

    useEffect(() => {
        useGuideStore.getState().setWebRTCBridge({
            isConnected: connectionState === 'connected' && !isMockMode,
            sendStepControl,
            sendPreferences,
        });
    }, [connectionState, isMockMode, sendStepControl, sendPreferences]);

    useEffect(() => {
        return () => {
            useGuideStore.getState().clearWebRTCBridge();
            cleanup();
        };
    }, [cleanup]);

    // --------------------------------------------------------------------------
    // Return Hook API
    // --------------------------------------------------------------------------

    return {
        connectionState,
        remoteStream,
        remoteAudioStream,
        remoteVideoStream,
        isSpeaking,
        error,
        messages,
        connect,
        disconnect,
        isSupported,
        isMockMode,
        sendImage,
        sendMessage,
        sendPreferences,
        sendStepControl,
    };
}

export default useWebRTCAvatar;
