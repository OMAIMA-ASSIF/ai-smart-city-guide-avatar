/**
 * Non-React mutable speech amplitude bridge so 60 fps audio updates drive the
 * 3D avatar's mouthOpen morph target without triggering React re-renders.
 *
 * Live WebRTC audio always takes precedence over browser TTS fallback.
 */

type SpeakingListener = (active: boolean) => void;

let liveLevel = 0;
let liveActive = false;
let fallbackLevel = 0;
let fallbackActive = false;
let lastNotifiedActive = false;

const listeners = new Set<SpeakingListener>();

function clamp01(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(1, Math.max(0, value));
}

function notifyIfChanged(): void {
    const active = liveActive || fallbackActive;
    if (active === lastNotifiedActive) return;
    lastNotifiedActive = active;
    for (const listener of listeners) {
        listener(active);
    }
}

export function setLiveSpeechLevel(level: number, active: boolean): void {
    liveLevel = active ? clamp01(level) : 0;
    liveActive = active;
    notifyIfChanged();
}

export function setFallbackSpeechLevel(level: number, active: boolean): void {
    fallbackLevel = active ? clamp01(level) : 0;
    fallbackActive = active;
    notifyIfChanged();
}

export function getActiveSpeechLevel(): number {
    if (liveActive) return liveLevel;
    if (fallbackActive) return fallbackLevel;
    return 0;
}

export function isLiveAudioActive(): boolean {
    return liveActive;
}

export function isAnyAudioSpeaking(): boolean {
    return liveActive || fallbackActive;
}

/** Fires only on boolean onset/offset transitions, never per audio frame. */
export function subscribeSpeakingActivity(listener: SpeakingListener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function resetSpeechChannel(): void {
    liveLevel = 0;
    liveActive = false;
    fallbackLevel = 0;
    fallbackActive = false;
    notifyIfChanged();
}
