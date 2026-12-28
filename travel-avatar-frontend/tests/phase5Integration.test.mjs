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
const repoRoot = path.resolve(frontendRoot, '..');
const require = createRequire(import.meta.url);

let tempDir;
let chatMessages;
let useGuideStore;
let dispatchServerMessage;
let MessageType;

before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm4-phase5-tests-'));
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
            path.join(frontendRoot, 'src', 'utils', 'chatMessages.ts'),
        ],
        { cwd: frontendRoot, stdio: 'pipe' }
    );
    process.env.NODE_PATH = path.join(frontendRoot, 'node_modules');
    Module._initPaths();

    ({ MessageType } = require(path.join(tempDir, 'types', 'messages.js')));
    ({ useGuideStore } = require(path.join(tempDir, 'stores', 'guideStore.js')));
    ({ dispatchServerMessage } = require(path.join(tempDir, 'utils', 'webrtcMessageHandler.js')));
    chatMessages = require(path.join(tempDir, 'utils', 'chatMessages.js'));
});

after(() => {
    if (tempDir && fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
});

function flattenKeys(obj, prefix = '') {
    const out = [];
    for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            out.push(...flattenKeys(v, key));
        } else {
            out.push(key);
        }
    }
    return out.sort();
}

describe('Phase 5 — OpenStreetMap tile provider regression', () => {
    it('uses tile.openstreetmap.org and contains zero cartocdn references', () => {
        const mapSource = fs.readFileSync(
            path.join(frontendRoot, 'src', 'components', 'LeafletMap.web.tsx'),
            'utf8'
        );
        assert.match(mapSource, /https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png/);
        assert.equal(mapSource.includes('cartocdn.com'), false);
        assert.equal(mapSource.includes('google.com/maps'), false);
    });
});

describe('Phase 5 — FR / EN / AR locale parity', () => {
    it('keeps identical key structure across fr.json, en.json and ar.json', () => {
        const fr = JSON.parse(
            fs.readFileSync(path.join(frontendRoot, 'src', 'i18n', 'locales', 'fr.json'), 'utf8')
        );
        const en = JSON.parse(
            fs.readFileSync(path.join(frontendRoot, 'src', 'i18n', 'locales', 'en.json'), 'utf8')
        );
        const ar = JSON.parse(
            fs.readFileSync(path.join(frontendRoot, 'src', 'i18n', 'locales', 'ar.json'), 'utf8')
        );
        const frKeys = flattenKeys(fr);
        const enKeys = flattenKeys(en);
        const arKeys = flattenKeys(ar);
        assert.deepEqual(enKeys, frKeys);
        assert.deepEqual(arKeys, frKeys);
        assert.ok(arKeys.includes('landmark.recognized'));
        assert.ok(arKeys.includes('sources.title'));
        assert.ok(arKeys.includes('tour.liveTour'));
        assert.ok(arKeys.includes('preferences.generate'));
    });
});

describe('Phase 5 — RAG source attachment and safe URL validation', () => {
    it('allows only http/https URLs and never fabricates citations for empty lists', () => {
        assert.equal(chatMessages.isSafeSourceUrl('https://en.wikipedia.org/wiki/Koutoubia'), true);
        assert.equal(chatMessages.isSafeSourceUrl('http://example.com/doc'), true);
        assert.equal(chatMessages.isSafeSourceUrl('javascript:alert(1)'), false);
        assert.equal(chatMessages.isSafeSourceUrl(''), false);

        assert.deepEqual(chatMessages.filterValidSources([]), []);
        assert.deepEqual(chatMessages.filterValidSources(undefined), []);

        const fixture = JSON.parse(
            fs.readFileSync(path.join(repoRoot, 'docs', 'fixtures', 'sources.sample.json'), 'utf8')
        );
        const initial = [{ id: 'a1', role: 'assistant', content: 'Koutoubia info' }];
        const unchanged = chatMessages.attachSourcesToMessages(initial, 'a1', 'ans-empty', []);
        assert.equal(unchanged, initial);
        assert.equal(unchanged[0].sources, undefined);

        const attached = chatMessages.attachSourcesToMessages(
            initial,
            'a1',
            fixture.answer_id,
            fixture.items
        );
        assert.equal(attached[0].answerId, 'ans-001');
        assert.equal(attached[0].sources.length, 2);
    });
});

describe('Phase 5 — M1 landmark_result statuses from fixtures', () => {
    it('handles recognized, uncertain and unknown fixtures without corrupting state', () => {
        const readFixture = (name) =>
            JSON.parse(fs.readFileSync(path.join(repoRoot, 'docs', 'fixtures', name), 'utf8'));

        const store = useGuideStore.getState();
        store.resetSession({ preservePreferences: false });

        for (const [file, expectedStatus, hasLandmark] of [
            ['landmark_result.recognized.json', 'recognized', true],
            ['landmark_result.uncertain.json', 'uncertain', false],
            ['landmark_result.unknown.json', 'unknown', false],
        ]) {
            const payload = { type: MessageType.LandmarkResult, ...readFixture(file) };
            const res = dispatchServerMessage(payload, useGuideStore.getState());
            assert.equal(res.handled, true);
            const current = useGuideStore.getState().landmarkResult;
            assert.equal(current.status, expectedStatus);
            assert.equal(Boolean(current.landmark), hasLandmark);
            assert.ok(Array.isArray(current.top_k) && current.top_k.length > 0);
        }
    });
});

describe('Phase 5 — Final stabilization regressions (itinerarySource, Home sync, disconnect reset)', () => {
    it('tracks itinerarySource across webrtc, rest and clear transitions', () => {
        const itinerary = JSON.parse(
            fs.readFileSync(path.join(repoRoot, 'docs', 'fixtures', 'itinerary.sample.json'), 'utf8')
        );
        const store = useGuideStore.getState();
        store.resetSession({ preservePreferences: false });
        assert.equal(useGuideStore.getState().itinerarySource, null);

        store.setItinerary(itinerary, 'rest');
        assert.equal(useGuideStore.getState().itinerarySource, 'rest');

        const res = dispatchServerMessage(
            { type: MessageType.ItineraryData, ...itinerary, itinerary_id: 'it-live' },
            useGuideStore.getState()
        );
        assert.equal(res.handled, true);
        assert.equal(useGuideStore.getState().itinerarySource, 'webrtc');

        store.setItinerary(null);
        assert.equal(useGuideStore.getState().itinerarySource, null);
    });

    it('keeps Home auto-focus, step click wiring, mobile Chat/Map parity and RTL mapSide', () => {
        const homeSource = fs.readFileSync(
            path.join(frontendRoot, 'app', '(protected)', 'home.tsx'),
            'utf8'
        );
        assert.match(homeSource, /itinerary\?\.itinerary_id/);
        assert.match(homeSource, /setRightPanelTab\('map'\)/);
        assert.match(homeSource, /onStepClick=/);
        assert.match(homeSource, /inspectedStepIndex/);
        assert.match(homeSource, /hasMobilePanel/);
        assert.match(homeSource, /mapSide=\{isRtl \? 'left' : 'right'\}/);

        const viewSource = fs.readFileSync(
            path.join(frontendRoot, 'src', 'components', 'WebRTCAvatarView.tsx'),
            'utf8'
        );
        assert.match(viewSource, /hasEmittedMessagesRef/);
        assert.match(viewSource, /onMessagesChange\?\.\(\[\]\)/);
    });
});
