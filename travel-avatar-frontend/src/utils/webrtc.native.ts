/**
 * Platform-specific WebRTC utilities
 * Native implementation - uses react-native-webrtc with graceful fallback
 * 
 * IMPORTANT: This file handles the case where react-native-webrtc is not available
 * (e.g., when running in Expo Go instead of a development build)
 */

let mediaDevicesApi: any = null;
let NativeRTCView: any = null;
let webrtcAvailable = false;

// Try to load react-native-webrtc, but gracefully fail if not available
try {
    const rnWebRTC = require('react-native-webrtc');
    mediaDevicesApi = rnWebRTC.mediaDevices;
    NativeRTCView = rnWebRTC.RTCView;
    webrtcAvailable = true;
} catch (e) {
    // react-native-webrtc not available (probably running in Expo Go)
    console.warn('react-native-webrtc not available - WebRTC features disabled');
    webrtcAvailable = false;
}

export const getMediaDevices = () => mediaDevicesApi;

export const RTCView = NativeRTCView;

export const isWebRTCAvailable = webrtcAvailable;

export const getMediaStream = (stream: any) => stream;
