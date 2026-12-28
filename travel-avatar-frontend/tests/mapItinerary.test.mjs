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
let mapGeometry;
let prefsValidation;
let useGuideStore;

before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm4-phase2-tests-'));
    const tscBin = path.join(frontendRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    const filesToCompile = [
        path.join(frontendRoot, 'src', 'types', 'messages.ts'),
        path.join(frontendRoot, 'src', 'types', 'itinerary.ts'),
        path.join(frontendRoot, 'src', 'stores', 'guideStore.ts'),
        path.join(frontendRoot, 'src', 'utils', 'mapGeometry.ts'),
        path.join(frontendRoot, 'src', 'utils', 'preferencesValidation.ts'),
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

    mapGeometry = require(path.join(tempDir, 'utils', 'mapGeometry.js'));
    prefsValidation = require(path.join(tempDir, 'utils', 'preferencesValidation.js'));
    ({ useGuideStore } = require(path.join(tempDir, 'stores', 'guideStore.js')));
});

after(() => {
    if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

describe('mapGeometry — GeoJSON routes, multi-day indexing and step states', () => {
    it('converts GeoJSON [lng, lat] LineString coordinates to Leaflet [lat, lng] order', () => {
        const itinerary = loadFixture('itinerary.sample');
        const routes = mapGeometry.extractDayRoutes(itinerary);
        assert.equal(routes.length, 1);
        assert.equal(routes[0].day, 0);
        assert.equal(routes[0].color, mapGeometry.DAY_COLORS[0]);
        assert.deepEqual(routes[0].positions, [
            [31.6237, -7.9937],
            [31.6258, -7.9891],
            [31.6216, -7.9831],
        ]);
    });

    it('handles multi-day itineraries with distinct day colors and fallback routes', () => {
        const multiDay = {
            itinerary_id: 'it-multi',
            summary: { days: 2, total_visit_min: 180, total_travel_min: 20, total_distance_km: 3.1 },
            days: [
                {
                    day: 0,
                    city_id: 'marrakech',
                    steps: [
                        { index: 0, poi: { id: 'p0', name: 'Stop 1', lat: 31.62, lng: -7.99, category: 'monument' }, arrival: '09:00', departure: '10:00', visit_minutes: 60, leg_from_previous: null },
                        { index: 1, poi: { id: 'p1', name: 'Stop 2', lat: 31.63, lng: -7.98, category: 'market' }, arrival: '10:10', departure: '11:10', visit_minutes: 60, leg_from_previous: { mode: 'walk', distance_m: 1200, duration_min: 10 } },
                    ],
                },
                {
                    day: 1,
                    city_id: 'fes',
                    steps: [
                        { index: 2, poi: { id: 'p2', name: 'Stop 3', lat: 34.06, lng: -4.97, category: 'religious' }, arrival: '09:00', departure: '10:00', visit_minutes: 60, leg_from_previous: null },
                        { index: 3, poi: { id: 'p3', name: 'Stop 4', lat: 34.07, lng: -4.96, category: 'museum' }, arrival: '10:10', departure: '11:10', visit_minutes: 60, leg_from_previous: { mode: 'walk', distance_m: 900, duration_min: 10 } },
                    ],
                },
            ],
            geojson: {
                type: 'FeatureCollection',
                features: [
                    {
                        type: 'Feature',
                        properties: { day: 0, kind: 'route' },
                        geometry: { type: 'LineString', coordinates: [[-7.99, 31.62], [-7.98, 31.63]] },
                    },
                    // Day 1 intentionally omits LineString to exercise fallback route building
                ],
            },
            warnings: [],
        };

        const routes = mapGeometry.extractDayRoutes(multiDay);
        assert.equal(routes.length, 2);
        assert.notEqual(routes[0].color, routes[1].color);
        assert.deepEqual(routes[1].positions, [
            [34.06, -4.97],
            [34.07, -4.96],
        ]);

        const flattened = mapGeometry.flattenItinerarySteps(multiDay);
        assert.deepEqual(flattened.map((f) => f.step.index), [0, 1, 2, 3]);

        // Verify navigation targets across multi-day boundary
        assert.deepEqual(
            mapGeometry.computeNavigationTargets(multiDay, null),
            { totalSteps: 4, currentIndex: null, canPrevious: false, canNext: true, canRepeat: false }
        );
        assert.deepEqual(
            mapGeometry.computeNavigationTargets(multiDay, { itinerary_id: 'it-multi', day: 0, index: 1, poi_id: 'p1', lat: 31.63, lng: -7.98, gesture: 'point', speech_id: 's1' }),
            { totalSteps: 4, currentIndex: 1, canPrevious: true, canNext: true, canRepeat: true }
        );
        assert.deepEqual(
            mapGeometry.computeNavigationTargets(multiDay, { itinerary_id: 'it-multi', day: 1, index: 3, poi_id: 'p3', lat: 34.07, lng: -4.96, gesture: 'point', speech_id: 's3' }),
            { totalSteps: 4, currentIndex: 3, canPrevious: true, canNext: false, canRepeat: true }
        );
    });

    it('computes upcoming, active and completed step states with active precedence', () => {
        const focus = loadFixture('step_focus.sample');
        assert.equal(mapGeometry.getStepVisualState(0, focus, []), 'upcoming');
        assert.equal(mapGeometry.getStepVisualState(1, focus, []), 'active');
        assert.equal(mapGeometry.getStepVisualState(1, focus, [1]), 'active');
        assert.equal(mapGeometry.getStepVisualState(2, focus, [2]), 'completed');
    });

    it('collects bounds points from itinerary, landmark and geocode layers', () => {
        const itinerary = loadFixture('itinerary.sample');
        const lm = loadFixture('landmark_result.recognized');
        const pts = mapGeometry.collectMapBoundsPoints({
            itinerary,
            landmarkResult: lm,
            geocodeLocations: [{ lat: 31.64, lng: -8.01, name: 'Test', desc: 'Desc' }],
        });
        assert.ok(pts.length >= 6);
        assert.ok(pts.some(([lat, lng]) => lat === 31.64 && lng === -8.01));
    });
});

describe('preferencesValidation — backend contract compliance', () => {
    it('validates valid inputs and produces exact Preferences payload', () => {
        const result = prefsValidation.validatePreferencesForm({
            city_ids: ['marrakech', 'fes'],
            days: '2',
            hours_per_day: '6',
            start_time: '09:00',
            interests: ['history', 'architecture'],
            pace: 'normal',
            transport: 'walk',
            step_free_only: true,
            rest_breaks: true,
            max_walk_km_per_day: '5',
            language: 'fr',
        });
        assert.equal(result.valid, true);
        assert.deepEqual(result.payload, {
            city_ids: ['marrakech', 'fes'],
            days: 2,
            hours_per_day: 6,
            start_time: '09:00',
            interests: ['history', 'architecture'],
            accessibility: {
                step_free_only: true,
                max_walk_km_per_day: 5,
                rest_breaks: true,
            },
            pace: 'normal',
            transport: 'walk',
            must_see: [],
            exclude: [],
            start_point: null,
            language: 'fr',
        });
    });

    it('rejects invalid cities, days, hours, start_time and negative walking distance', () => {
        const result = prefsValidation.validatePreferencesForm({
            city_ids: [],
            days: '15',
            hours_per_day: '0',
            start_time: '25:99',
            interests: [],
            pace: 'normal',
            transport: 'walk',
            step_free_only: false,
            rest_breaks: false,
            max_walk_km_per_day: '-2',
            language: 'fr',
        });
        assert.equal(result.valid, false);
        assert.ok(result.errors.city_ids);
        assert.ok(result.errors.days);
        assert.ok(result.errors.hours_per_day);
        assert.ok(result.errors.start_time);
        assert.ok(result.errors.max_walk_km_per_day);
    });
});

describe('guideStore WebRTC tour control bridge', () => {
    it('tracks connected/disconnected state cleanly without faking narration', () => {
        useGuideStore.getState().clearWebRTCBridge();
        assert.equal(useGuideStore.getState().isWebRTCConnected, false);
        assert.equal(useGuideStore.getState().sendStepControlAction, null);

        const stubControl = async () => true;
        const stubPrefs = async () => true;
        useGuideStore.getState().setWebRTCBridge({
            isConnected: true,
            sendStepControl: stubControl,
            sendPreferences: stubPrefs,
        });
        assert.equal(useGuideStore.getState().isWebRTCConnected, true);
        assert.equal(useGuideStore.getState().sendStepControlAction, stubControl);

        useGuideStore.getState().clearWebRTCBridge();
        assert.equal(useGuideStore.getState().isWebRTCConnected, false);
        assert.equal(useGuideStore.getState().sendStepControlAction, null);
    });
});
