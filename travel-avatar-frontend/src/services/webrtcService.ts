/**
 * WebRTC Service
 * 
 * Strict implementation matching index_heygen_webrtc.html reference.
 */

import { Platform } from 'react-native';

// ============================================================================
// Constants - Exactly matching reference implementation
// ============================================================================

const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.l.google.com:5349' },
    { urls: 'stun:stun1.l.google.com:3478' },
    { urls: 'stun:stun1.l.google.com:5349' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:5349' },
    { urls: 'stun:stun3.l.google.com:3478' },
    { urls: 'stun:stun3.l.google.com:5349' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:5349' },
];

// API URL from claude.md
const DEFAULT_API_URL = 'http://localhost:3001/offer';

// Image chunk size - exactly matching reference
const CHUNK_SIZE = 16000;

// ============================================================================
// WebRTC Service Class
// ============================================================================

export class WebRTCService {
    private peerConnection: any = null;
    private dataChannel: any = null;
    private apiUrl: string;
    private onTrackCallback: ((event: any) => void) | null = null;
    private onConnectionStateCallback: ((state: string) => void) | null = null;
    private onMessageCallback: ((message: any) => void) | null = null;
    private RTCPeerConnection: any;
    private RTCSessionDescription: any;

    constructor(apiUrl: string = DEFAULT_API_URL) {
        this.apiUrl = apiUrl;

        // Load platform-specific implementations
        if (Platform.OS === 'web') {
            this.RTCPeerConnection = (window as any).RTCPeerConnection || (window as any).webkitRTCPeerConnection;
            this.RTCSessionDescription = (window as any).RTCSessionDescription;
        } else {
            try {
                const rnWebRTC = require('react-native-webrtc');
                this.RTCPeerConnection = rnWebRTC.RTCPeerConnection;
                this.RTCSessionDescription = rnWebRTC.RTCSessionDescription;
            } catch (e) {
                console.warn('react-native-webrtc not available');
            }
        }
    }

    // --------------------------------------------------------------------------
    // createConnection - Matches createSmallWebRTCConnection from reference
    // --------------------------------------------------------------------------

    async createConnection(audioTrack?: any): Promise<any> {
        this.cleanup();

        if (!this.RTCPeerConnection) {
            throw new Error('RTCPeerConnection not available on this platform');
        }

        // Create peer connection with exact ICE servers from reference
        this.peerConnection = new this.RTCPeerConnection({ iceServers: ICE_SERVERS });

        // Setup event handlers
        this.setupPeerConnectionEventListeners();

        // Create data channel - exactly "images" as in reference
        this.dataChannel = this.peerConnection.createDataChannel("images");
        this.setupDataChannelEvents();

        // Add transceivers - exactly matching reference
        if (audioTrack) {
            this.peerConnection.addTransceiver(audioTrack, { direction: 'sendrecv' });
        } else {
            this.peerConnection.addTransceiver('audio', { direction: 'sendrecv' });
        }
        this.peerConnection.addTransceiver('video', { direction: 'sendrecv' });

        return this.peerConnection;
    }

    // --------------------------------------------------------------------------
    // Event Listeners - Matching addPeerConnectionEventListeners from reference
    // --------------------------------------------------------------------------

    private setupPeerConnectionEventListeners(): void {
        if (!this.peerConnection) return;

        this.peerConnection.oniceconnectionstatechange = () => {
            console.log('ICE connection state:', this.peerConnection?.iceConnectionState);
        };

        this.peerConnection.onconnectionstatechange = () => {
            const connectionState = this.peerConnection?.connectionState;
            console.log('Connection state:', connectionState);

            if (this.onConnectionStateCallback) {
                this.onConnectionStateCallback(connectionState);
            }
        };

        this.peerConnection.onicecandidate = (event: any) => {
            if (event.candidate) {
                console.log('New ICE candidate:', event.candidate);
            } else {
                console.log('All ICE candidates sent');
            }
        };

        this.peerConnection.ontrack = (event: any) => {
            console.log('Received track:', event.track.kind);
            if (this.onTrackCallback) {
                this.onTrackCallback(event);
            }
        };
    }

    private setupDataChannelEvents(): void {
        if (!this.dataChannel) return;

        this.dataChannel.onopen = () => {
            console.log('Data channel opened');
        };

        this.dataChannel.onclose = () => {
            console.log('Data channel closed');
        };

        this.dataChannel.onerror = (error: any) => {
            console.error('Data channel error:', error);
        };

        this.dataChannel.onmessage = (event: any) => {
            console.log('📨 ========== DataChannel Message ==========');
            console.log('📨 Raw data:', event.data);
            if (this.onMessageCallback) {
                try {
                    const data = JSON.parse(event.data);
                    console.log('📨 Parsed type:', data.type);
                    console.log('📨 Full data:', JSON.stringify(data, null, 2));
                    this.onMessageCallback(data);
                } catch (error) {
                    console.error('❌ Parse error:', error);
                    console.error('❌ Raw that failed:', event.data);
                }
            } else {
                console.warn('⚠️ No message callback registered');
            }
            console.log('📨 ==========================================');
        };
    }

    // --------------------------------------------------------------------------
    // negotiate - Matches connect flow from reference
    // --------------------------------------------------------------------------

    async negotiate(language: string = 'en'): Promise<void> {
        if (!this.peerConnection) {
            throw new Error('Peer connection not initialized. Call createConnection first.');
        }

        // Create and set local description
        const offer = await this.peerConnection.createOffer();
        await this.peerConnection.setLocalDescription(offer);

        // Wait for ICE gathering - matching waitForIceGatheringComplete
        await this.waitForIceGatheringComplete();

        // Exchange offer with server
        const localDescription = this.peerConnection.localDescription;
        const response = await fetch(this.apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sdp: localDescription.sdp,
                type: localDescription.type,
                language: language,
            }),
        });

        if (!response.ok) {
            throw new Error(`Server error: ${response.status}`);
        }

        const answer = await response.json();
        await this.peerConnection.setRemoteDescription(
            new this.RTCSessionDescription(answer)
        );
    }

    // --------------------------------------------------------------------------
    // waitForIceGatheringComplete - Exactly matching reference
    // --------------------------------------------------------------------------

    private async waitForIceGatheringComplete(timeoutMs: number = 2000): Promise<void> {
        if (!this.peerConnection) return;

        if (this.peerConnection.iceGatheringState === 'complete') return;

        console.log('Waiting for ICE gathering. Current state:', this.peerConnection.iceGatheringState);

        return new Promise((resolve) => {
            let timeoutId: ReturnType<typeof setTimeout>;

            const checkState = () => {
                console.log('icegatheringstatechange:', this.peerConnection?.iceGatheringState);
                if (this.peerConnection?.iceGatheringState === 'complete') {
                    cleanup();
                    resolve();
                }
            };

            const onTimeout = () => {
                console.warn(`ICE gathering timed out after ${timeoutMs} ms.`);
                cleanup();
                resolve();
            };

            const cleanup = () => {
                if (Platform.OS === 'web') {
                    this.peerConnection?.removeEventListener?.('icegatheringstatechange', checkState);
                } else {
                    if (this.peerConnection) {
                        this.peerConnection.onicegatheringstatechange = null;
                    }
                }
                clearTimeout(timeoutId);
            };

            if (Platform.OS === 'web') {
                this.peerConnection.addEventListener('icegatheringstatechange', checkState);
            } else {
                this.peerConnection.onicegatheringstatechange = checkState;
            }

            timeoutId = setTimeout(onTimeout, timeoutMs);
            checkState();
        });
    }

    // --------------------------------------------------------------------------
    // sendImage - Exactly matching reference imageUploadEl.addEventListener
    // --------------------------------------------------------------------------

    async sendImage(base64: string): Promise<void> {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            console.warn('Data channel not ready');
            return;
        }

        console.log('📸 Uploading image...');

        const chunks = Math.ceil(base64.length / CHUNK_SIZE);
        console.log(`Sending ${chunks} chunks...`);

        for (let i = 0; i < chunks; i++) {
            // Wait for buffer to drain if needed (backpressure handling)
            await this.waitForBufferDrain();

            const chunk = base64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);

            try {
                this.dataChannel.send(JSON.stringify({
                    type: 'image_chunk',
                    chunk: chunk,
                    index: i,
                    total: chunks,
                }));
            } catch (e) {
                console.error(`Error sending chunk ${i}:`, e);
                // Wait and retry once
                await new Promise(resolve => setTimeout(resolve, 100));
                if (this.dataChannel?.readyState === 'open') {
                    this.dataChannel.send(JSON.stringify({
                        type: 'image_chunk',
                        chunk: chunk,
                        index: i,
                        total: chunks,
                    }));
                }
            }

            // Small delay between chunks to prevent flooding
            if (i < chunks - 1) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
        }

        console.log('✅ Image sent');
    }

    // Helper to wait for DataChannel buffer to drain
    private async waitForBufferDrain(): Promise<void> {
        if (!this.dataChannel) return;

        const MAX_BUFFER = 64 * 1024; // 64KB threshold
        const CHECK_INTERVAL = 50; // Check every 50ms

        while (this.dataChannel && this.dataChannel.bufferedAmount > MAX_BUFFER) {
            await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL));
            // Check if channel was closed/nullified during wait
            if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
                return; // Just return instead of throwing
            }
        }
    }

    // --------------------------------------------------------------------------
    // sendMessage - Send text message via DataChannel
    // --------------------------------------------------------------------------

    async sendMessage(text: string): Promise<void> {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            console.warn('Data channel not ready for text message');
            return;
        }

        console.log('💬 Sending text message...');

        this.dataChannel.send(JSON.stringify({
            type: 'text_input',
            text: text,
        }));

        console.log('✅ Text message sent');
    }

    // --------------------------------------------------------------------------
    // Callback setters
    // --------------------------------------------------------------------------

    onTrack(callback: (event: any) => void): void {
        this.onTrackCallback = callback;
        if (this.peerConnection) {
            this.peerConnection.ontrack = callback;
        }
    }

    onConnectionStateChange(callback: (state: string) => void): void {
        this.onConnectionStateCallback = callback;
    }

    onMessage(callback: (message: any) => void): void {
        this.onMessageCallback = callback;
    }

    getConnectionState(): string | null {
        return this.peerConnection?.connectionState ?? null;
    }

    // --------------------------------------------------------------------------
    // cleanup - Matching disconnect from reference
    // --------------------------------------------------------------------------

    cleanup(): void {
        if (this.dataChannel) {
            this.dataChannel.close();
            this.dataChannel = null;
        }
        if (this.peerConnection) {
            this.peerConnection.close();
            this.peerConnection = null;
        }
        // Don't clear callbacks here, as createConnection calls cleanup() 
        // and we want callbacks to persist across connection resets if the service instance is alive.
        // this.onTrackCallback = null;
        // this.onConnectionStateCallback = null;
        // this.onMessageCallback = null;
    }
}

// ============================================================================
// Factory Function
// ============================================================================

export const createWebRTCService = (apiUrl?: string): WebRTCService => {
    return new WebRTCService(apiUrl);
};

export default WebRTCService;
