/**
 * WebRTC utilities index file
 * 
 * This file re-exports from platform-specific implementations:
 * - webrtc.web.ts for web platform
 * - webrtc.native.ts for React Native (iOS/Android)
 * 
 * Metro bundler automatically selects the correct file based on platform.
 */

// Default export for TypeScript - actual implementation comes from .web.ts or .native.ts
export const getMediaDevices = (): MediaDevices | null => null;
export const RTCView: any = null;
export const isWebRTCAvailable = false;
export const getMediaStream = (stream: any) => stream;
