import { useGuideStore } from '../stores/guideStore';
import type { Language } from '../types/messages';
import { isLiveAudioActive, setFallbackSpeechLevel } from '../utils/speechChannel';

export interface SpeechVoiceLike {
    lang: string;
    name: string;
    localService?: boolean;
}

export interface SpeechUtteranceLike {
    text: string;
    lang: string;
    voice: SpeechVoiceLike | null;
    rate: number;
    pitch: number;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: ((event?: unknown) => void) | null;
}

export interface SpeechBackend {
    getVoices(): SpeechVoiceLike[];
    createUtterance(text: string): SpeechUtteranceLike;
    speak(utterance: SpeechUtteranceLike): void;
    cancel(): void;
}

export interface SpeakOptions {
    lang?: Language;
    rate?: number;
    pitch?: number;
    isLiveAudioActive?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (error?: unknown) => void;
}

const LANG_PREFIX_PREFERENCES: Record<Language, string[]> = {
    fr: ['fr-fr', 'fr-ca', 'fr'],
    en: ['en-us', 'en-gb', 'en'],
    ar: ['ar-sa', 'ar-ma', 'ar-eg', 'ar'],
};

const DEFAULT_BCP47: Record<Language, string> = {
    fr: 'fr-FR',
    en: 'en-US',
    ar: 'ar-SA',
};

function createBrowserBackend(): SpeechBackend | null {
    if (
        typeof window === 'undefined' ||
        typeof window.speechSynthesis === 'undefined' ||
        typeof SpeechSynthesisUtterance === 'undefined'
    ) {
        return null;
    }
    const synth = window.speechSynthesis;
    return {
        getVoices: () => synth.getVoices(),
        createUtterance: (text: string) =>
            new SpeechSynthesisUtterance(text) as unknown as SpeechUtteranceLike,
        speak: (utterance) =>
            synth.speak(utterance as unknown as SpeechSynthesisUtterance),
        cancel: () => synth.cancel(),
    };
}

/**
 * Lightweight Web Speech API TTS fallback for disconnected/REST preview mode.
 * Strictly refuses to play while live WebRTC/Cartesia audio is active.
 */
export class BrowserTTSService {
    private readonly backendFactory: () => SpeechBackend | null;
    private readonly liveGuard: () => boolean;
    private readonly onLevel: (level: number, active: boolean) => void;

    private muted = false;
    private speaking = false;
    private lastText: string | null = null;
    private lastOptions: SpeakOptions = {};
    private mouthTimer: ReturnType<typeof setInterval> | null = null;
    private mouthPhase = 0;

    constructor(deps?: {
        backend?: SpeechBackend | null;
        isLiveBlocked?: () => boolean;
        onLevel?: (level: number, active: boolean) => void;
    }) {
        this.backendFactory =
            deps && 'backend' in deps ? () => deps.backend ?? null : createBrowserBackend;
        this.liveGuard =
            deps?.isLiveBlocked ??
            (() => isLiveAudioActive() || useGuideStore.getState().isWebRTCConnected);
        this.onLevel = deps?.onLevel ?? setFallbackSpeechLevel;
    }

    isSupported(): boolean {
        return this.backendFactory() !== null;
    }

    isMuted(): boolean {
        return this.muted;
    }

    isSpeaking(): boolean {
        return this.speaking;
    }

    setMuted(muted: boolean): void {
        this.muted = muted;
        if (muted) {
            this.stop();
        }
    }

    selectVoice(lang: Language, voices?: SpeechVoiceLike[]): SpeechVoiceLike | null {
        const list = voices ?? this.backendFactory()?.getVoices() ?? [];
        if (list.length === 0) return null;
        const prefs = LANG_PREFIX_PREFERENCES[lang] ?? [lang];
        for (const prefix of prefs) {
            const exact = list.find((v) => v.lang.toLowerCase() === prefix);
            if (exact) return exact;
            const match = list.find((v) => v.lang.toLowerCase().startsWith(prefix));
            if (match) return match;
        }
        return null;
    }

    speak(text: string, options: SpeakOptions = {}): boolean {
        const trimmed = text.trim();
        if (!trimmed) return false;
        if (this.muted) return false;
        if (options.isLiveAudioActive || this.liveGuard()) {
            // Never play browser fallback TTS alongside live Cartesia/WebRTC audio.
            return false;
        }

        const backend = this.backendFactory();
        if (!backend) return false;

        this.stop();
        this.lastText = trimmed;
        this.lastOptions = { ...options };

        const lang: Language = options.lang ?? 'fr';
        const utterance = backend.createUtterance(trimmed);
        utterance.lang = DEFAULT_BCP47[lang];
        utterance.voice = this.selectVoice(lang, backend.getVoices());
        utterance.rate = options.rate ?? 1.0;
        utterance.pitch = options.pitch ?? 1.0;

        utterance.onstart = () => {
            this.speaking = true;
            this.startMouthPulse();
            options.onStart?.();
        };
        utterance.onend = () => {
            this.finishSpeech();
            options.onEnd?.();
        };
        utterance.onerror = (event) => {
            this.finishSpeech();
            options.onError?.(event);
        };

        try {
            backend.speak(utterance);
            return true;
        } catch (error) {
            this.finishSpeech();
            options.onError?.(error);
            return false;
        }
    }

    replay(): boolean {
        if (!this.lastText) return false;
        return this.speak(this.lastText, this.lastOptions);
    }

    stop(): void {
        const wasSpeaking = this.speaking;
        this.finishSpeech();
        if (wasSpeaking) {
            try {
                this.backendFactory()?.cancel();
            } catch {
                // Ignore cancel errors on unsupported/closing contexts.
            }
        }
    }

    private startMouthPulse(): void {
        this.stopMouthPulse();
        this.mouthPhase = 0;
        this.onLevel(0.25, true);
        // Gentle speech cadence while Web Speech API is active (no PCM buffer exposed by browser API).
        this.mouthTimer = setInterval(() => {
            this.mouthPhase += 0.65;
            const level =
                0.28 +
                0.22 * Math.abs(Math.sin(this.mouthPhase)) +
                0.15 * Math.abs(Math.sin(this.mouthPhase * 2.1));
            this.onLevel(Math.min(0.75, level), true);
        }, 70);
    }

    private stopMouthPulse(): void {
        if (this.mouthTimer !== null) {
            clearInterval(this.mouthTimer);
            this.mouthTimer = null;
        }
        this.onLevel(0, false);
    }

    private finishSpeech(): void {
        this.speaking = false;
        this.stopMouthPulse();
    }
}

export const ttsService = new BrowserTTSService();
export default ttsService;
