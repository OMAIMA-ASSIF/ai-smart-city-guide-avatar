/**
 * Platform-specific WebRTC utilities
 * Web implementation - uses native browser APIs
 */

// Web uses native browser APIs
export const getMediaDevices = () => {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
        return navigator.mediaDevices;
    }
    return null;
};

// Web doesn't have RTCView - returns null
export const RTCView = null;

// Flag to indicate WebRTC is available
export const isWebRTCAvailable = typeof navigator !== 'undefined' && navigator.mediaDevices;

// Web uses native MediaStream
export const getMediaStream = (stream: MediaStream) => stream;
