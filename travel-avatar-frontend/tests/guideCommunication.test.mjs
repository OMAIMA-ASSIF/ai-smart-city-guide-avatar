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
const fixturesDir = path.resolve(frontendRoot, '..', 'docs', 'fixtures');
const require = createRequire(import.meta.url);

function loadFixture(name) {
    return JSON.parse(fs.readFileSync(path.join(fixturesDir, `${name}.json`), 'utf8'));
}

let tempDir;
let MessageType;
let useGuideStore;
let dispatchServerMessage;
let buildPreferencesMessage;
let buildStepControlMessage;
let buildImageChunkMessages;

before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm4-phase1-tests-'));
    const tscBin = path.join(frontendRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    const filesToCompile = [
        path.join(frontendRoot, 'src', 'types', 'messages.ts'),
        path.join(frontendRoot, 'src', 'types', 'itinerary.ts'),
        path.join(frontendRoot, 'src', 'stores', 'guideStore.ts'),
        path.join(frontendRoot, 'src', 'utils', 'webrtcMessageHandler.ts'),
        path.join(frontendRoot, 'src', 'utils', 'webrtcMessages.ts'),
    ];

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
            ...filesToCompile,
        ],
        { cwd: frontendRoot, stdio: 'pipe' }
    );

    process.env.NODE_PATH = path.join(frontendRoot, 'node_modules');
    Module._initPaths();

    ({ MessageType } = require(path.join(tempDir, 'types', 'messages.js')));
    ({ useGuideStore } = require(path.join(tempDir, 'stores', 'guideStore.js')));
    ({ dispatchServerMessage } = require(path.join(tempDir, 'utils', 'webrtcMessageHandler.js')));
    ({
        buildPreferencesMessage,
        buildStepControlMessage,
        buildImageChunkMessages,
    } = require(path.join(tempDir, 'utils', 'webrtcMessages.js')));
});

after(() => {
    if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

describe('guideStore & incoming WebRTC event dispatching', () => {
    before(() => {
        useGuideStore.getState().resetSession({ preservePreferences: false });
    });

    it('handles landmark_result fixtures (recognized, uncertain, unknown)', () => {
        const store = useGuideStore.getState();
        store.resetSession({ preservePreferences: false });

        for (const status of ['recognized', 'uncertain', 'unknown']) {
            const fixture = loadFixture(`landmark_result.${status}`);
            const result = dispatchServerMessage(
                { type: MessageType.LandmarkResult, ...fixture },
                useGuideStore.getState()
            );
            assert.equal(result.handled, true);
            assert.equal(result.type, MessageType.LandmarkResult);
            assert.deepEqual(useGuideStore.getState().landmarkResult, fixture);
            assert.equal(
                useGuideStore.getState().avatarGesture,
                status === 'recognized' ? 'point' : 'none'
            );
        }
    });

    it('handles sources fixture and indexes items by answer_id', () => {
        const fixture = loadFixture('sources.sample');
        const result = dispatchServerMessage(
            { type: MessageType.Sources, ...fixture },
            useGuideStore.getState()
        );
        assert.equal(result.handled, true);
        assert.deepEqual(useGuideStore.getState().sources, fixture);
        assert.deepEqual(
            useGuideStore.getState().sourcesByAnswer[fixture.answer_id],
            fixture.items
        );
    });

    it('handles itinerary_data, step_focus, step_done progression and ignores mismatched IDs', () => {
        const itinerary = loadFixture('itinerary.sample');
        const stepFocus = loadFixture('step_focus.sample');

        const itRes = dispatchServerMessage(
            { type: MessageType.ItineraryData, ...itinerary },
            useGuideStore.getState()
        );
        assert.equal(itRes.handled, true);
        assert.deepEqual(useGuideStore.getState().itinerary, itinerary);
        assert.equal(useGuideStore.getState().itinerarySource, 'webrtc');
        assert.equal(useGuideStore.getState().activeStep, null);
        assert.deepEqual(useGuideStore.getState().completedStepIndices, []);

        // Focus step from matching itinerary
        const focusRes = dispatchServerMessage(
            { type: MessageType.StepFocus, ...stepFocus },
            useGuideStore.getState()
        );
        assert.equal(focusRes.handled, true);
        assert.deepEqual(useGuideStore.getState().activeStep, stepFocus);
        assert.equal(useGuideStore.getState().avatarGesture, stepFocus.gesture);
        assert.equal(useGuideStore.getState().avatarInteractionState, 'guiding');

        // Mismatched itinerary_id must be ignored
        dispatchServerMessage(
            { type: MessageType.StepFocus, ...stepFocus, itinerary_id: 'other-itinerary' },
            useGuideStore.getState()
        );
        assert.equal(useGuideStore.getState().activeStep.itinerary_id, itinerary.itinerary_id);

        // Complete step (and verify duplicate step_done stays deduplicated)
        dispatchServerMessage(
            { type: MessageType.StepDone, itinerary_id: itinerary.itinerary_id, index: 1 },
            useGuideStore.getState()
        );
        dispatchServerMessage(
            { type: MessageType.StepDone, itinerary_id: itinerary.itinerary_id, index: 1 },
            useGuideStore.getState()
        );
        dispatchServerMessage(
            { type: MessageType.StepDone, itinerary_id: 'other-itinerary', index: 2 },
            useGuideStore.getState()
        );
        assert.deepEqual(useGuideStore.getState().completedStepIndices, [1]);
        assert.equal(useGuideStore.getState().avatarGesture, 'none');
        assert.equal(useGuideStore.getState().avatarInteractionState, 'idle');

        // Replacing itinerary resets activeStep and completedStepIndices
        const replacement = { ...itinerary, itinerary_id: 'it-002' };
        dispatchServerMessage(
            { type: MessageType.ItineraryData, ...replacement },
            useGuideStore.getState()
        );
        assert.equal(useGuideStore.getState().itinerary.itinerary_id, 'it-002');
        assert.equal(useGuideStore.getState().activeStep, null);
        assert.deepEqual(useGuideStore.getState().completedStepIndices, []);
    });

    it('handles geocode_data, stt_interim, stt_final, llm_chunk and llm_complete', () => {
        const validLoc = { lat: 31.6295, lng: -7.9811, name: 'Marrakech', desc: 'Red City' };
        const invalidLoc = { lat: 'bad', name: 'Broken' };
        dispatchServerMessage(
            { type: MessageType.GeocodeData, locations: [validLoc, invalidLoc] },
            useGuideStore.getState()
        );
        assert.deepEqual(useGuideStore.getState().geocodeLocations, [validLoc]);

        dispatchServerMessage(
            { type: MessageType.SttInterim, text: 'Tell me about' },
            useGuideStore.getState()
        );
        assert.equal(useGuideStore.getState().sttInterim, 'Tell me about');
        assert.equal(useGuideStore.getState().avatarInteractionState, 'listening');

        dispatchServerMessage(
            { type: MessageType.SttFinal, text: 'Tell me about Koutoubia' },
            useGuideStore.getState()
        );
        assert.equal(useGuideStore.getState().sttInterim, '');
        assert.equal(useGuideStore.getState().avatarInteractionState, 'thinking');

        dispatchServerMessage(
            { type: MessageType.LlmChunk, text: 'Koutoubia is ' },
            useGuideStore.getState()
        );
        assert.equal(useGuideStore.getState().avatarInteractionState, 'speaking');

        dispatchServerMessage({ type: MessageType.LlmComplete }, useGuideStore.getState());
        assert.equal(useGuideStore.getState().avatarInteractionState, 'idle');
    });

    it('safely ignores unknown and malformed messages', () => {
        const beforeState = useGuideStore.getState();
        const cases = [
            null,
            undefined,
            'not-an-object',
            42,
            { type: 'unknown_future_event', foo: 'bar' },
            { type: MessageType.LandmarkResult, status: 'invalid' },
            { type: MessageType.Sources, answer_id: 123 },
            { type: MessageType.ItineraryData, itinerary_id: 'x' },
            { type: MessageType.StepFocus, itinerary_id: 'x', index: -1 },
            { type: MessageType.StepDone, itinerary_id: 'x', index: 1.5 },
            { type: MessageType.GeocodeData, locations: 'invalid' },
        ];

        for (const payload of cases) {
            const res = dispatchServerMessage(payload, useGuideStore.getState());
            assert.equal(res.handled, false);
        }

        assert.equal(useGuideStore.getState().itinerary, beforeState.itinerary);
        assert.equal(useGuideStore.getState().landmarkResult, beforeState.landmarkResult);
    });

    it('resets session state cleanly with configurable preference preservation', () => {
        const prefs = loadFixture('preferences.sample');
        useGuideStore.getState().setPreferences(prefs);
        useGuideStore.getState().setSttInterim('partial');
        useGuideStore.getState().setAvatarGesture('wave');

        useGuideStore.getState().resetSession();
        assert.equal(useGuideStore.getState().itinerary, null);
        assert.equal(useGuideStore.getState().itinerarySource, null);
        assert.equal(useGuideStore.getState().landmarkResult, null);
        assert.equal(useGuideStore.getState().sttInterim, '');
        assert.equal(useGuideStore.getState().avatarGesture, 'none');
        assert.equal(useGuideStore.getState().avatarInteractionState, 'idle');
        assert.deepEqual(useGuideStore.getState().preferences, prefs);

        useGuideStore.getState().resetSession({ preservePreferences: false });
        assert.equal(useGuideStore.getState().preferences, null);
    });
});

describe('outgoing WebRTC message builders', () => {
    it('builds preferences message matching contract', () => {
        const prefs = loadFixture('preferences.sample');
        const msg = buildPreferencesMessage(prefs);
        assert.deepEqual(msg, { type: MessageType.Preferences, ...prefs });
    });

    it('builds step_control messages and validates goto index', () => {
        assert.deepEqual(buildStepControlMessage('next'), {
            type: MessageType.StepControl,
            action: 'next',
        });
        assert.deepEqual(buildStepControlMessage('previous'), {
            type: MessageType.StepControl,
            action: 'previous',
        });
        assert.deepEqual(buildStepControlMessage('repeat'), {
            type: MessageType.StepControl,
            action: 'repeat',
        });
        assert.deepEqual(buildStepControlMessage('goto', 0), {
            type: MessageType.StepControl,
            action: 'goto',
            index: 0,
        });
        assert.throws(() => buildStepControlMessage('goto'), RangeError);
        assert.throws(() => buildStepControlMessage('goto', -1), RangeError);
        assert.throws(() => buildStepControlMessage('goto', 1.2), RangeError);
    });

    it('builds image_chunk messages with session_id, image_id, 0-based index and exact reassembly', () => {
        const sample = 'A'.repeat(100) + 'B'.repeat(55);
        const { imageId, chunks } = buildImageChunkMessages(sample, {
            sessionId: 'user-42',
            imageId: 'img-test-01',
            chunkSize: 60,
        });
        assert.equal(imageId, 'img-test-01');
        assert.equal(chunks.length, 3);
        chunks.forEach((chunk, i) => {
            assert.equal(chunk.type, MessageType.ImageChunk);
            assert.equal(chunk.session_id, 'user-42');
            assert.equal(chunk.image_id, 'img-test-01');
            assert.equal(chunk.index, i);
            assert.equal(chunk.total, 3);
        });
        assert.equal(chunks.map((c) => c.chunk).join(''), sample);
    });
});
