/**
 * WebRTC Types
 * Type definitions for WebRTC avatar streaming
 */

import type { Preferences } from './messages';
import type { MapSide } from '../utils/avatarAnimation';
import type { StepControlAction } from '../utils/webrtcMessages';

// ============================================================================
// Connection States
// ============================================================================

export type WebRTCConnectionState =
    | 'disconnected'
    | 'connecting'
    | 'connected'
    | 'failed';

// ============================================================================
// Service Types
// ============================================================================

export interface RTCOfferPayload {
    sdp: string;
    type: RTCSdpType;
}

export interface RTCAnswerResponse {
    sdp: string;
    type: RTCSdpType;
}

export interface WebRTCConfig {
    /** STUN/TURN server configurations */
    iceServers: RTCIceServer[];
    /** ICE gathering timeout in ms */
    iceGatheringTimeout: number;
}

// ============================================================================
// Hook State Types
// ============================================================================

export interface WebRTCAvatarState {
    connectionState: WebRTCConnectionState;
    remoteStream: MediaStream | null;
    remoteAudioStream: MediaStream | null;
    remoteVideoStream: MediaStream | null;
    isSpeaking: boolean;
    error: string | null;
    messages: any[];
}

export interface WebRTCAvatarActions {
    connect: (languageOverride?: string) => Promise<void>;
    disconnect: () => void;
    sendImage?: (base64: string, imageId?: string) => Promise<string | undefined>;
    sendMessage?: (text: string) => Promise<void>;
    sendPreferences?: (preferences: Preferences) => Promise<boolean>;
    sendStepControl?: (action: StepControlAction, index?: number) => Promise<boolean>;
}

export type UseWebRTCAvatarReturn = WebRTCAvatarState & WebRTCAvatarActions;

// ============================================================================
// Component Props & Ref
// ============================================================================

export interface WebRTCAvatarViewProps {
    /** Width of the avatar view */
    width?: number;
    /** Height of the avatar view */
    height?: number;
    /** API endpoint URL */
    apiUrl?: string;
    /** Side of the avatar where the map sits from the viewer's perspective */
    mapSide?: MapSide;
    /** Callback when connection state changes */
    onConnectionChange?: (state: WebRTCConnectionState) => void;
    /** Callback when speaking state changes */
    onSpeakingChange?: (isSpeaking: boolean) => void;
    /** Callback when messages change */
    onMessagesChange?: (messages: any[]) => void;
}

/** Ref handle exposed by WebRTCAvatarView */
export interface WebRTCAvatarViewRef {
    connect: (languageOverride?: string) => Promise<void>;
    disconnect: () => void;
    sendImage?: (base64: string, imageId?: string) => Promise<string | undefined>;
    sendMessage?: (text: string) => Promise<void>;
    sendPreferences?: (preferences: Preferences) => Promise<boolean>;
    sendStepControl?: (action: StepControlAction, index?: number) => Promise<boolean>;
    connectionState: WebRTCConnectionState;
    isSupported: boolean;
}
