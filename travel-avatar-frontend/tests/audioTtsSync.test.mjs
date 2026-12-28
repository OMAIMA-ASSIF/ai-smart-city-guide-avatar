import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

let tempDir;
let speechChannel;
let audioAnalyzer;
let ttsMod;
let useGuideStore;
let dispatchServerMessage;
let MessageType;

before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm4-phase4-tests-'));
    const tscBin = path.join(frontendRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(
        process.execPath,
        [
            tscBin,
            '--module', 'commonjs',
            '--moduleResolution', 'node',
            '--target', 'es2020',
            '--esModuleInterop',
            '--skipLibCheck',
            '--strict',
            '--rootDir', path.join(frontendRoot, 'src'),
            '--outDir', tempDir,
            path.join(frontendRoot, 'src', 'types', 'messages.ts'),
            path.join(frontendRoot, 'src', 'types', 'itinerary.ts'),
            path.join(frontendRoot, 'src', 'stores', 'guideStore.ts'),
            path.join(frontendRoot, 'src', 'utils', 'webrtcMessages.ts'),
            path.join(frontendRoot, 'src', 'utils', 'webrtcMessageHandler.ts'),
            path.join(frontendRoot, 'src', 'utils', 'speechChannel.ts'),
            path.join(frontendRoot, 'src', 'utils', 'audioAnalyzer.ts'),
            path.join(frontendRoot, 'src', 'services', 'ttsService.ts'),
        ],
        { cwd: frontendRoot, stdio: 'pipe' }
    );
    process.env.NODE_PATH = path.join(frontendRoot, 'node_modules');
    Module._initPaths();

    ({ MessageType } = require(path.join(tempDir, 'types', 'messages.js')));
    ({ useGuideStore } = require(path.join(tempDir, 'stores', 'guideStore.js')));
    ({ dispatchServerMessage } = require(path.join(tempDir, 'utils', 'webrtcMessageHandler.js')));
    speechChannel = require(path.join(tempDir, 'utils', 'speechChannel.js'));
    audioAnalyzer = require(path.join(tempDir, 'utils', 'audioAnalyzer.js'));
    ttsMod = require(path.join(tempDir, 'services', 'ttsService.js'));
});

after(() => {
    speechChannel?.resetSpeechChannel();
    if (tempDir && fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
});

function createFakeSpeechBackend(voices = []) {
    const state = { spoken: [], cancelled: 0 };
    return {
        state,
        getVoices: () => voices,
        createUtterance: (text) => ({
            text,
            lang: '',
            voice: null,
            rate: 1,
            pitch: 1,
            onstart: null,
            onend: null,
            onerror: null,
        }),
        speak: (u) => {
            state.spoken.push(u);
        },
        cancel: () => {
            state.cancelled += 1;
        },
    };
}

describe('audioAnalyzer — RMS, normalization and smoothing', () => {
    it('computes RMS for silence and active float/byte buffers', () => {
        assert.equal(audioAnalyzer.computeRmsAmplitude(new Float32Array([])), 0);
        assert.equal(audioAnalyzer.computeRmsAmplitude(new Float32Array([0, 0, 0])), 0);
        assert.equal(audioAnalyzer.computeRmsAmplitude(new Uint8Array([128, 128, 128])), 0);
        const rmsFloat = audioAnalyzer.computeRmsAmplitude(new Float32Array([0.5, -0.5]));
        assert.ok(Math.abs(rmsFloat - 0.5) < 1e-6);
    });

    it('clamps silence below noise floor to 0 and loud speech to 1', () => {
        assert.equal(audioAnalyzer.normalizeSpeechAmplitude(0.01), 0);
        assert.equal(audioAnalyzer.normalizeSpeechAmplitude(0.018), 0);
        const mid = audioAnalyzer.normalizeSpeechAmplitude(0.1);
        assert.ok(mid > 0 && mid < 1);
        assert.equal(audioAnalyzer.normalizeSpeechAmplitude(0.9), 1);
    });

    it('opens faster than it closes and settles cleanly to 0 in silence', () => {
        const s = audioAnalyzer.createSpeechLevelSmoother();
        const rise = s.next(1.0);
        assert.ok(rise > 0.4);
        const drop = s.next(0);
        assert.ok(drop > 0.3 && drop < rise);
        let settled = drop;
        for (let i = 0; i < 40; i++) settled = s.next(0);
        assert.equal(settled, 0);
    });
});

describe('speechChannel — live priority and transition notifications', () => {
    it('prefers live WebRTC audio over fallback TTS and fires listener only on transitions', () => {
        speechChannel.resetSpeechChannel();
        const events = [];
        const unsub = speechChannel.subscribeSpeakingActivity((active) => events.push(active));

        speechChannel.setFallbackSpeechLevel(0.4, true);
        assert.equal(speechChannel.getActiveSpeechLevel(), 0.4);
        speechChannel.setFallbackSpeechLevel(0.5, true); // no new transition
        assert.deepEqual(events, [true]);

        speechChannel.setLiveSpeechLevel(0.85, true);
        assert.equal(speechChannel.getActiveSpeechLevel(), 0.85);
        assert.deepEqual(events, [true]); // still speaking

        speechChannel.resetSpeechChannel();
        assert.equal(speechChannel.getActiveSpeechLevel(), 0);
        assert.deepEqual(events, [true, false]);
        unsub();
    });
});

describe('BrowserTTSService — fallback, mutual exclusion and languages', () => {
    it('selects matching voices for fr, en and ar and handles missing voices gracefully', () => {
        const voices = [
            { lang: 'fr-FR', name: 'Amelie' },
            { lang: 'en-US', name: 'Samantha' },
            { lang: 'ar-SA', name: 'Tarik' },
        ];
        const tts = new ttsMod.BrowserTTSService({
            backend: createFakeSpeechBackend(voices),
            isLiveBlocked: () => false,
            onLevel: () => {},
        });
        assert.equal(tts.selectVoice('fr').name, 'Amelie');
        assert.equal(tts.selectVoice('en').name, 'Samantha');
        assert.equal(tts.selectVoice('ar').name, 'Tarik');
        assert.equal(tts.selectVoice('ar', []), null);
    });

    it('prefers masculine voices over feminine voices for fr, en and ar and falls back gracefully', () => {
        const voices = [
            { lang: 'fr-FR', name: 'Microsoft Hortense - French (Female)' },
            { lang: 'fr-FR', name: 'Microsoft Paul - French' },
            { lang: 'en-US', name: 'Samantha' },
            { lang: 'en-US', name: 'Microsoft David - English' },
            { lang: 'ar-SA', name: 'Microsoft Zariyah' },
            { lang: 'ar-SA', name: 'Microsoft Hamed' },
        ];
        const tts = new ttsMod.BrowserTTSService({
            backend: createFakeSpeechBackend(voices),
            isLiveBlocked: () => false,
            onLevel: () => {},
        });
        assert.equal(tts.selectVoice('fr').name, 'Microsoft Paul - French');
        assert.equal(tts.selectVoice('en').name, 'Microsoft David - English');
        assert.equal(tts.selectVoice('ar').name, 'Microsoft Hamed');
        // Fallback when only feminine voices exist
        assert.equal(
            tts.selectVoice('fr', [{ lang: 'fr-FR', name: 'Microsoft Hortense' }]).name,
            'Microsoft Hortense'
        );
    });

    it('supports speak, replay, stop and mute and blocks playback during live audio', () => {
        const fake = createFakeSpeechBackend([{ lang: 'fr-FR', name: 'Amelie' }]);
        const levels = [];
        let liveBlocked = false;
        const tts = new ttsMod.BrowserTTSService({
            backend: fake,
            isLiveBlocked: () => liveBlocked,
            onLevel: (level, active) => levels.push({ level, active }),
        });

        let started = 0;
        let ended = 0;
        assert.equal(
            tts.speak('Bonjour Marrakech', {
                lang: 'fr',
                onStart: () => { started += 1; },
                onEnd: () => { ended += 1; },
            }),
            true
        );
        assert.equal(fake.state.spoken.length, 1);
        fake.state.spoken[0].onstart();
        assert.equal(started, 1);
        assert.equal(tts.isSpeaking(), true);
        assert.ok(levels.some((l) => l.active && l.level > 0));

        // End clears speaking and mouth level
        fake.state.spoken[0].onend();
        assert.equal(ended, 1);
        assert.equal(tts.isSpeaking(), false);
        assert.deepEqual(levels[levels.length - 1], { level: 0, active: false });

        // Replay re-speaks last text
        assert.equal(tts.replay(), true);
        assert.equal(fake.state.spoken.length, 2);
        fake.state.spoken[1].onstart();

        // Mute immediately cancels active speech
        tts.setMuted(true);
        assert.equal(tts.isSpeaking(), false);
        assert.equal(fake.state.cancelled, 1);
        assert.equal(tts.speak('Should not play'), false);

        // Unmute, but live WebRTC audio active => still strictly blocked
        tts.setMuted(false);
        liveBlocked = true;
        assert.equal(tts.speak('Should not overlap Cartesia'), false);
    });

    it('handles unsupported browser environments without throwing', () => {
        const tts = new ttsMod.BrowserTTSService({
            backend: null,
            isLiveBlocked: () => false,
            onLevel: () => {},
        });
        assert.equal(tts.isSupported(), false);
        assert.equal(tts.speak('Hello'), false);
        assert.doesNotThrow(() => tts.stop());
    });
});

describe('llm_complete does not override active audio playback', () => {
    it('keeps speaking state while isAudioSpeaking is true and clears once silent', () => {
        const store = useGuideStore.getState();
        store.resetSession({ preservePreferences: false });
        store.setAvatarInteractionState('speaking');
        store.setAudioSpeaking(true);

        dispatchServerMessage({ type: MessageType.LlmComplete }, useGuideStore.getState());
        assert.equal(useGuideStore.getState().avatarInteractionState, 'speaking');

        useGuideStore.getState().setAudioSpeaking(false);
        dispatchServerMessage({ type: MessageType.LlmComplete }, useGuideStore.getState());
        assert.equal(useGuideStore.getState().avatarInteractionState, 'idle');
    });
});
