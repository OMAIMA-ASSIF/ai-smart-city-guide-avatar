import { setLiveSpeechLevel } from './speechChannel';

export interface AmplitudeOptions {
    noiseFloor?: number;
    gain?: number;
}

export interface SmootherOptions {
    attack?: number;
    release?: number;
    silenceThreshold?: number;
}

export interface SpeechLevelSmoother {
    next(rawLevel: number): number;
    reset(): void;
}

export interface WebAudioMonitor {
    resume(): Promise<void>;
    dispose(): void;
}

/** Computes RMS amplitude in [0, 1] from float [-1, 1] or byte [0, 255] time-domain samples. */
export function computeRmsAmplitude(samples: Float32Array | Uint8Array): number {
    if (samples.length === 0) return 0;
    let sumSq = 0;
    if (samples instanceof Float32Array) {
        for (let i = 0; i < samples.length; i++) {
            const v = samples[i];
            sumSq += v * v;
        }
    } else {
        for (let i = 0; i < samples.length; i++) {
            const v = (samples[i] - 128) / 128;
            sumSq += v * v;
        }
    }
    return Math.sqrt(sumSq / samples.length);
}

/** Maps raw RMS amplitude to a normalized [0, 1] mouthOpen value with a silence floor. */
export function normalizeSpeechAmplitude(
    rms: number,
    options?: AmplitudeOptions
): number {
    const noiseFloor = options?.noiseFloor ?? 0.018;
    const gain = options?.gain ?? 4.8;
    if (!Number.isFinite(rms) || rms <= noiseFloor) return 0;
    return Math.min(1, (rms - noiseFloor) * gain);
}

/** Asymmetric smoother: fast mouth opening (attack), smooth closing (release). */
export function createSpeechLevelSmoother(
    options?: SmootherOptions
): SpeechLevelSmoother {
    const attack = options?.attack ?? 0.45;
    const release = options?.release ?? 0.18;
    const silenceThreshold = options?.silenceThreshold ?? 0.025;
    let value = 0;

    return {
        next(rawLevel: number): number {
            const target = Number.isFinite(rawLevel) ? Math.min(1, Math.max(0, rawLevel)) : 0;
            const factor = target > value ? attack : release;
            value += (target - value) * factor;
            if (value < silenceThreshold && target === 0) {
                value = 0;
            }
            return value;
        },
        reset(): void {
            value = 0;
        },
    };
}

/**
 * Monitors a remote WebRTC MediaStream via Web Audio AnalyserNode and feeds the
 * normalized speech amplitude directly into speechChannel (zero React renders).
 */
export function createWebAudioMonitor(
    stream: MediaStream,
    options?: {
        silenceHoldMs?: number;
        onLevel?: (level: number, active: boolean) => void;
    }
): WebAudioMonitor {
    const noop: WebAudioMonitor = {
        resume: async () => {},
        dispose: () => {},
    };

    if (typeof window === 'undefined') return noop;
    const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return noop;

    let ctx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let frameId = 0;
    let disposed = false;

    const silenceHoldMs = options?.silenceHoldMs ?? 300;
    const emit = options?.onLevel ?? setLiveSpeechLevel;
    const smoother = createSpeechLevelSmoother();

    try {
        ctx = new AudioCtx();
        source = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5;
        // Connect only to analyser (playback is handled by the single <audio> element).
        source.connect(analyser);
    } catch {
        source?.disconnect();
        analyser?.disconnect();
        if (ctx && ctx.state !== 'closed') {
            void ctx.close().catch(() => {});
        }
        return noop;
    }

    const samples = new Uint8Array(analyser.fftSize);
    let lastActiveAt = 0;
    let isSpeakingNow = false;

    const tick = () => {
        if (disposed || !analyser || !ctx) return;
        frameId = requestAnimationFrame(tick);

        if (ctx.state !== 'running') {
            if (isSpeakingNow) {
                isSpeakingNow = false;
                smoother.reset();
                emit(0, false);
            }
            return;
        }

        analyser.getByteTimeDomainData(samples);
        const rms = computeRmsAmplitude(samples);
        const normalized = normalizeSpeechAmplitude(rms);
        const level = smoother.next(normalized);
        const now = performance.now();

        if (level > 0.025) {
            lastActiveAt = now;
            isSpeakingNow = true;
        } else if (isSpeakingNow && now - lastActiveAt > silenceHoldMs) {
            isSpeakingNow = false;
        }

        emit(level, isSpeakingNow);
    };

    if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
    }
    frameId = requestAnimationFrame(tick);

    return {
        async resume() {
            if (disposed || !ctx || ctx.state !== 'suspended') return;
            try {
                await ctx.resume();
            } catch {
                // Browser still blocked autoplay until user interaction.
            }
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            cancelAnimationFrame(frameId);
            source?.disconnect();
            analyser?.disconnect();
            source = null;
            analyser = null;
            if (ctx && ctx.state !== 'closed') {
                void ctx.close().catch(() => {});
            }
            ctx = null;
            smoother.reset();
            emit(0, false);
        },
    };
}
