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
let anim;
let THREE;
let rigMod;
let useGuideStore;
const fixturesDir = path.resolve(frontendRoot, '..', 'docs', 'fixtures');

function loadFixture(name) {
    return JSON.parse(fs.readFileSync(path.join(fixturesDir, `${name}.json`), 'utf8'));
}

before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm4-phase3-tests-'));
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
            path.join(frontendRoot, 'src', 'utils', 'avatarAnimation.ts'),
            path.join(frontendRoot, 'src', 'utils', 'avatarRig.ts'),
        ],
        { cwd: frontendRoot, stdio: 'pipe' }
    );
    process.env.NODE_PATH = path.join(frontendRoot, 'node_modules');
    Module._initPaths();
    anim = require(path.join(tempDir, 'utils', 'avatarAnimation.js'));
    rigMod = require(path.join(tempDir, 'utils', 'avatarRig.js'));
    ({ useGuideStore } = require(path.join(tempDir, 'stores', 'guideStore.js')));
    THREE = require('three');
});

after(() => {
    if (tempDir && fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
});

function run(controller, seconds, fps = 60) {
    const dt = 1 / fps;
    let frame;
    for (let i = 0; i < Math.round(seconds * fps); i++) frame = controller.update(dt);
    return frame;
}

function clonePose(frame) {
    return JSON.parse(JSON.stringify(frame.pose));
}

function maxPoseDelta(a, b) {
    let max = 0;
    for (const bone of Object.keys(a)) {
        for (const axis of ['x', 'y', 'z']) max = Math.max(max, Math.abs(a[bone][axis] - b[bone][axis]));
    }
    return max;
}

describe('AvatarAnimationController — gestures and interruption', () => {
    it('starts relaxed: arms lowered, idle state dominant, no gesture', () => {
        const c = new anim.AvatarAnimationController();
        const frame = run(c, 0.5);
        const snap = c.getDebugSnapshot();
        assert.equal(snap.activeGesture, null);
        assert.ok(snap.interactionWeights.idle > 0.9);
        // A-pose avatar: relaxed arms tuck slightly inward (-Z on left, +Z on right)
        assert.ok(frame.pose.LeftArm.z < -0.15 && frame.pose.LeftArm.z > -0.5);
        assert.ok(frame.pose.RightArm.z > 0.15 && frame.pose.RightArm.z < 0.5);
    });

    it('wave raises the right arm, then returns to idle on its own', () => {
        const c = new anim.AvatarAnimationController();
        run(c, 0.3);
        assert.equal(c.trigger('wave', 'e1'), true);
        const waving = run(c, 1.0);
        assert.ok(c.getDebugSnapshot().gestureWeights.wave > 0.9);
        assert.ok(waving.pose.RightArm.z < 0, 'right arm raised above relaxed (+1.2) pose');
        run(c, 4.0); // hold (2.8s) + release
        const snap = c.getDebugSnapshot();
        assert.equal(snap.activeGesture, null);
        assert.ok(snap.gestureWeights.wave < 0.02, 'wave fully released');
    });

    it('point uses the arm on the map side and turns toward the map', () => {
        const right = new anim.AvatarAnimationController({ mapSide: 'right' });
        run(right, 0.2);
        right.trigger('point', 'p1');
        const fr = run(right, 1.2);
        // Map on viewer's right => avatar's LEFT arm raises (+Z > 0.5), RIGHT stays relaxed (+Z > 0.15)
        assert.ok(fr.pose.LeftArm.z > 0.5);
        assert.ok(fr.pose.RightArm.z > 0.15 && fr.pose.RightArm.z < 0.5);
        assert.ok(fr.pose.Head.y > 0.2, 'head yaws toward +X side');

        const left = new anim.AvatarAnimationController({ mapSide: 'left' });
        run(left, 0.2);
        left.trigger('point', 'p1');
        const fl = run(left, 1.2);
        assert.ok(fl.pose.RightArm.z < -0.5, 'avatar right arm extends for map on viewer left');
        assert.ok(fl.pose.LeftArm.z < -0.15 && fl.pose.LeftArm.z > -0.5);
        assert.ok(fl.pose.Head.y < -0.2);
    });

    it('a new gesture interrupts the previous one with a smooth cross-fade', () => {
        const c = new anim.AvatarAnimationController();
        run(c, 0.2);
        c.trigger('wave', 'w');
        run(c, 0.8);
        let previous = clonePose(c.update(1 / 60));
        c.trigger('point', 'p');
        let maxStep = 0;
        for (let i = 0; i < 90; i++) {
            const next = clonePose(c.update(1 / 60));
            maxStep = Math.max(maxStep, maxPoseDelta(previous, next));
            previous = next;
        }
        // The wave's own 2 Hz forearm sway peaks near 0.08 rad/frame at 60 fps; a pop would be far larger.
        assert.ok(maxStep < 0.12, `no visual pop between frames (max ${maxStep.toFixed(4)} rad)`);
        const snap = c.getDebugSnapshot();
        assert.equal(snap.activeGesture, 'point');
        assert.ok(snap.gestureWeights.point > 0.9);
        assert.ok(snap.gestureWeights.wave < 0.1);
    });

    it('retriggering the same gesture with a new event id restarts hold and pulses', () => {
        const c = new anim.AvatarAnimationController();
        c.trigger('point', 'step:it-1:sp-1');
        run(c, 4.0);
        assert.equal(c.getDebugSnapshot().activeGesture, 'point');
        const pulseBefore = c.getDebugSnapshot().pulse;
        assert.ok(pulseBefore < 0.01);
        // Repeat step -> backend sends a fresh speech_id
        assert.equal(c.trigger('point', 'step:it-1:sp-2'), true);
        assert.ok(c.getDebugSnapshot().pulse > 0.99, 'emphasis pulse retriggered');
        run(c, 1.0); // 5.0s since first trigger; would have expired without restart
        assert.equal(c.getDebugSnapshot().activeGesture, 'point');
    });

    it('ignores a duplicate event id but accepts the same gesture with a new id', () => {
        const c = new anim.AvatarAnimationController();
        assert.equal(c.trigger('wave', 'same'), true);
        assert.equal(c.trigger('wave', 'same'), false);
        assert.equal(c.trigger('wave', 'different'), true);
    });

    it('release() and gesture "none" smoothly return to the interaction pose', () => {
        const c = new anim.AvatarAnimationController();
        c.trigger('point', 'p');
        run(c, 1.0);
        c.release();
        run(c, 3.0);
        assert.ok(c.getDebugSnapshot().gestureWeights.point < 0.02);

        c.trigger('wave', 'w2');
        run(c, 0.8);
        c.trigger('none', 'done');
        run(c, 3.0);
        assert.ok(c.getDebugSnapshot().gestureWeights.wave < 0.02);
    });
});

describe('AvatarAnimationController — interaction states and timing', () => {
    it('cross-fades interaction weights and keeps them normalized', () => {
        const c = new anim.AvatarAnimationController();
        c.setInteractionState('listening');
        run(c, 3.0);
        let w = c.getDebugSnapshot().interactionWeights;
        assert.ok(w.listening > 0.95 && w.idle < 0.05);
        c.setInteractionState('thinking');
        run(c, 0.4);
        w = c.getDebugSnapshot().interactionWeights;
        const sum = Object.values(w).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(sum - 1) < 0.05, 'weights stay normalized during a transition');
    });

    it('each interaction state produces a distinct head pose', () => {
        const heads = {};
        for (const state of ['idle', 'listening', 'thinking', 'speaking', 'guiding']) {
            const c = new anim.AvatarAnimationController({ mapSide: 'right' });
            c.setInteractionState(state);
            heads[state] = run(c, 4.0).pose.Head;
        }
        assert.ok(heads.guiding.y > heads.idle.y + 0.1, 'guiding turns toward the map');
        assert.ok(Math.abs(heads.listening.z - heads.idle.z) > 0.03, 'listening tilts the head');
        assert.ok(heads.thinking.x < heads.idle.x, 'thinking looks upward');
    });

    it('is frame-rate independent (30 fps and 144 fps converge on the same pose)', () => {
        const a = new anim.AvatarAnimationController();
        const b = new anim.AvatarAnimationController();
        a.trigger('point', 'p');
        b.trigger('point', 'p');
        a.setInteractionState('guiding');
        b.setInteractionState('guiding');
        const fa = clonePose(run(a, 2.0, 30));
        const fb = clonePose(run(b, 2.0, 144));
        assert.ok(maxPoseDelta(fa, fb) < 0.03, `delta ${maxPoseDelta(fa, fb).toFixed(4)}`);
    });

    it('clamps huge frame gaps (tab switch) instead of jumping', () => {
        const c = new anim.AvatarAnimationController();
        c.trigger('wave', 'w');
        c.update(30); // 30 s stall
        assert.ok(c.getDebugSnapshot().time <= 0.1 + 1e-9);
        assert.equal(c.getDebugSnapshot().activeGesture, 'wave');
    });

    it('prepares audio-driven mouth movement without faking lip-sync', () => {
        const c = new anim.AvatarAnimationController();
        c.setInteractionState('speaking');
        assert.equal(run(c, 1.0).morphs.mouthOpen, 0, 'no level => mouth stays closed');
        c.setSpeechLevel(0.8);
        assert.ok(run(c, 0.5).morphs.mouthOpen > 0.7);
        c.setSpeechLevel(null);
        assert.ok(run(c, 1.0).morphs.mouthOpen < 0.02);
    });
});

describe('avatarRig — rest transforms are preserved', () => {
    function buildSkeleton() {
        const root = new THREE.Group();
        const names = anim.AVATAR_BONES;
        const bones = {};
        for (const name of names) {
            const b = new THREE.Bone();
            b.name = name;
            bones[name] = b;
        }
        // Minimal hierarchy: Hips > Spine > Spine1 > Spine2 > (Neck > Head, shoulders > arms)
        bones.Hips.add(bones.Spine);
        bones.Spine.add(bones.Spine1);
        bones.Spine1.add(bones.Spine2);
        bones.Spine2.add(bones.Neck, bones.LeftShoulder, bones.RightShoulder);
        bones.Neck.add(bones.Head);
        bones.LeftShoulder.add(bones.LeftArm);
        bones.LeftArm.add(bones.LeftForeArm);
        bones.LeftForeArm.add(bones.LeftHand);
        bones.RightShoulder.add(bones.RightArm);
        bones.RightArm.add(bones.RightForeArm);
        bones.RightForeArm.add(bones.RightHand);
        // Give a few bones non-trivial rest rotations (like a real exported rig)
        bones.LeftArm.rotation.set(0.3, -0.2, 0.1);
        bones.RightArm.rotation.set(-0.1, 0.4, -0.25);
        bones.Head.rotation.set(0.05, 0, 0.02);
        bones.LeftShoulder.position.set(0.1, 0.2, 0);
        bones.RightShoulder.position.set(-0.1, 0.2, 0);
        root.add(bones.Hips);
        root.updateMatrixWorld(true);
        return { root, bones };
    }

    it('applying a pose and zero-offset restores the exact rest quaternion (no accumulation)', () => {
        const { root, bones } = buildSkeleton();
        const rest = {};
        for (const [n, b] of Object.entries(bones)) rest[n] = b.quaternion.clone();
        const rig = rigMod.createAvatarRig(root);
        const c = new anim.AvatarAnimationController();
        c.trigger('wave', 'w');
        for (let i = 0; i < 60; i++) rig.apply(c.update(1 / 60));
        // Pose is clearly different from rest while waving
        assert.ok(bones.RightArm.quaternion.angleTo(rest.RightArm) > 0.3);
        for (let i = 0; i < 540; i++) rig.apply(c.update(1 / 60));
        // A zero frame must reproduce the rest transform exactly
        const zero = { pose: {}, morphs: { mouthOpen: 0, mouthSmile: 0 } };
        for (const name of anim.AVATAR_BONES) zero.pose[name] = { x: 0, y: 0, z: 0 };
        rig.apply(zero);
        for (const name of anim.AVATAR_BONES) {
            assert.ok(bones[name].quaternion.angleTo(rest[name]) < 1e-6, `${name} back at rest`);
        }
        rig.resetToRest();
        for (const name of anim.AVATAR_BONES) {
            assert.ok(bones[name].quaternion.angleTo(rest[name]) < 1e-6);
        }
    });

    it('is deterministic: the same frame always produces the same bone rotation', () => {
        const { root, bones } = buildSkeleton();
        const rig = rigMod.createAvatarRig(root);
        const c = new anim.AvatarAnimationController();
        const frame = c.update(1 / 60);
        rig.apply(frame);
        const first = bones.LeftArm.quaternion.clone();
        for (let i = 0; i < 50; i++) rig.apply(frame);
        assert.ok(bones.LeftArm.quaternion.angleTo(first) < 1e-6);
    });

    it('rotates in model-space: a +Z offset on a rest-rotated arm bone turns it about world Z', () => {
        const { root, bones } = buildSkeleton();
        const rig = rigMod.createAvatarRig(root);
        const before = bones.LeftArm.getWorldQuaternion(new THREE.Quaternion());
        const frame = { pose: {}, morphs: { mouthOpen: 0, mouthSmile: 0 } };
        for (const name of anim.AVATAR_BONES) frame.pose[name] = { x: 0, y: 0, z: 0 };
        frame.pose.LeftArm.z = -0.8;
        rig.apply(frame);
        root.updateMatrixWorld(true);
        const after = bones.LeftArm.getWorldQuaternion(new THREE.Quaternion());
        const delta = after.clone().multiply(before.clone().invert());
        const axisAngle = new THREE.Euler().setFromQuaternion(delta, 'XYZ');
        assert.ok(Math.abs(axisAngle.z + 0.8) < 1e-6, 'pure world -Z rotation of 0.8 rad');
        assert.ok(Math.abs(axisAngle.x) < 1e-6 && Math.abs(axisAngle.y) < 1e-6);
    });

    it('camera framing keeps head and both arms visible across aspect ratios', () => {
        for (const aspect of [0.5, 1, 1.78]) {
            const camera = new THREE.PerspectiveCamera();
            rigMod.frameAvatarCamera(camera, aspect);
            const d = camera.position.z;
            const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            assert.ok(d * tanHalf >= rigMod.AVATAR_FRAMING.halfHeight - 1e-9, 'vertical fit');
            assert.ok(d * tanHalf * aspect >= rigMod.AVATAR_FRAMING.halfWidth - 1e-9, 'horizontal fit');
        }
    });
});

describe('guideStore -> AvatarAnimationController synchronization', () => {
    it('triggers point on recognized landmark, re-triggers on repeated step_focus with fresh speech_id, ignores duplicate speech_id, and releases on step_done', () => {
        const store = useGuideStore.getState();
        store.resetSession({ preservePreferences: false });
        const c = new anim.AvatarAnimationController({ mapSide: 'right' });

        // Recognized landmark triggers point with a unique event id
        const lm = loadFixture('landmark_result.recognized');
        store.setLandmarkResult(lm);
        const s1 = useGuideStore.getState();
        assert.equal(s1.avatarGesture, 'point');
        assert.ok(s1.avatarGestureEventId);
        assert.equal(c.trigger(s1.avatarGesture, s1.avatarGestureEventId), true);

        // Load itinerary + step_focus fixture
        const itinerary = loadFixture('itinerary.sample');
        const stepFocus = loadFixture('step_focus.sample');
        store.setItinerary(itinerary);
        store.focusStep(stepFocus);
        const s2 = useGuideStore.getState();
        assert.equal(s2.avatarInteractionState, 'guiding');
        assert.equal(s2.avatarGestureEventId, `step:${stepFocus.itinerary_id}:${stepFocus.speech_id}`);
        assert.equal(c.trigger(s2.avatarGesture, s2.avatarGestureEventId), true);

        // Duplicate delivery of the exact same speech_id is idempotent (ignored)
        assert.equal(c.trigger(s2.avatarGesture, s2.avatarGestureEventId), false);

        // Repeated step produces a fresh speech_id -> retriggers point gesture
        store.focusStep({ ...stepFocus, speech_id: 'sp-002' });
        const s3 = useGuideStore.getState();
        assert.notEqual(s3.avatarGestureEventId, s2.avatarGestureEventId);
        assert.equal(c.trigger(s3.avatarGesture, s3.avatarGestureEventId), true);

        // step_done releases gesture back to idle
        store.markStepDone({ itinerary_id: itinerary.itinerary_id, index: stepFocus.index });
        const s4 = useGuideStore.getState();
        assert.equal(s4.avatarGesture, 'none');
        assert.equal(s4.avatarInteractionState, 'idle');
        assert.equal(c.trigger(s4.avatarGesture, s4.avatarGestureEventId), true);
        assert.equal(c.getDebugSnapshot().activeGesture, null);
    });
});
