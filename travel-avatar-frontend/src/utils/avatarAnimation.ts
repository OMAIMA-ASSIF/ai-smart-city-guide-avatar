import type { Gesture } from '../types/messages';
import type { AvatarInteractionState } from '../stores/guideStore';

/**
 * Procedural animation controller for the guide avatar.
 *
 * Pure math, no Three.js dependency: it outputs per-bone rotation OFFSETS
 * (Euler angles in radians, expressed in the avatar's model-space axes at its
 * rest pose) plus morph-target weights. The renderer (avatarRig.ts) applies
 * these offsets on top of each bone's untouched rest transform every frame,
 * so nothing ever accumulates.
 *
 * Model-space conventions (avatar faces the camera, +Z toward the viewer):
 *   +X  = viewer's right  = avatar's LEFT side
 *   -X  = viewer's left   = avatar's RIGHT side
 *   +Y  = up
 * The bundled avatar rests in an A-pose (arms already ~30.6 deg from vertical),
 * so small negative Z offsets on the left arm (+X) bring it down beside the body,
 * positive Z raises it outward/upward, and negative X swings it forward (+Z).
 */

export const AVATAR_BONES = [
    'Hips',
    'Spine',
    'Spine1',
    'Spine2',
    'Neck',
    'Head',
    'LeftShoulder',
    'LeftArm',
    'LeftForeArm',
    'LeftHand',
    'RightShoulder',
    'RightArm',
    'RightForeArm',
    'RightHand',
] as const;

export type AvatarBone = (typeof AVATAR_BONES)[number];

export interface Euler3 {
    x: number;
    y: number;
    z: number;
}

export type AvatarPose = Record<AvatarBone, Euler3>;

export interface AvatarMorphs {
    mouthOpen: number;
    mouthSmile: number;
}

export interface AvatarFrame {
    pose: AvatarPose;
    morphs: AvatarMorphs;
}

/** Which side of the avatar the map is on, from the VIEWER's point of view. */
export type MapSide = 'left' | 'right';

type ActiveGesture = 'wave' | 'point';

export interface AvatarDebugSnapshot {
    interaction: AvatarInteractionState;
    activeGesture: ActiveGesture | null;
    gestureWeights: { wave: number; point: number };
    interactionWeights: Record<AvatarInteractionState, number>;
    pulse: number;
    lastEventId: string | null;
    time: number;
}

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------

const MAX_FRAME_DT = 0.1; // seconds; protects against tab-switch time jumps
const WAVE_HOLD_SECONDS = 2.8;
const POINT_HOLD_SECONDS = 4.5;
const GESTURE_IN_SMOOTH_TIME = 0.34; // seconds, critically damped (no abrupt start)
const GESTURE_OUT_SMOOTH_TIME = 0.55;
const INTERACTION_SMOOTH_TIME = 0.5;
const PULSE_DECAY = 3.2;
const MOUTH_LAMBDA = 22;

const TAU = Math.PI * 2;

const STATES: AvatarInteractionState[] = ['idle', 'listening', 'thinking', 'speaking', 'guiding'];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Frame-rate independent exponential smoothing factor. */
export function dampFactor(lambda: number, dt: number): number {
    return 1 - Math.exp(-lambda * dt);
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

/**
 * Critically damped spring step. Unlike a plain exponential ease it starts
 * with zero velocity, so gestures accelerate smoothly instead of snapping.
 * Linear in (value, velocity), so independent weights keep their sum.
 */
function smoothDamp(
    current: number,
    target: number,
    velocity: number,
    smoothTime: number,
    dt: number
): [number, number] {
    if (dt <= 0) return [current, velocity];
    const omega = 2 / smoothTime;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = current - target;
    const temp = (velocity + omega * change) * dt;
    return [target + (change + temp) * decay, (velocity - omega * temp) * decay];
}

function clamp01(value: number): number {
    return Math.min(1, Math.max(0, value));
}

function createPose(): AvatarPose {
    const pose = {} as AvatarPose;
    for (const bone of AVATAR_BONES) {
        pose[bone] = { x: 0, y: 0, z: 0 };
    }
    return pose;
}

function resetPose(pose: AvatarPose): void {
    for (const bone of AVATAR_BONES) {
        const e = pose[bone];
        e.x = 0;
        e.y = 0;
        e.z = 0;
    }
}

function add(pose: AvatarPose, bone: AvatarBone, x: number, y: number, z: number, w = 1): void {
    const e = pose[bone];
    e.x += x * w;
    e.y += y * w;
    e.z += z * w;
}

function blendToward(pose: AvatarPose, bone: AvatarBone, target: Euler3, w: number): void {
    const e = pose[bone];
    e.x = lerp(e.x, target.x, w);
    e.y = lerp(e.y, target.y, w);
    e.z = lerp(e.z, target.z, w);
}

/**
 * Mirror an offset for the opposite arm. Arms are symmetric about the YZ
 * plane, so yaw (Y) and roll (Z) flip sign while pitch (X) is shared.
 */
function mirror(e: Euler3): Euler3 {
    return { x: e.x, y: -e.y, z: -e.z };
}

type ArmBones = { shoulder: AvatarBone; arm: AvatarBone; forearm: AvatarBone; hand: AvatarBone };

const LEFT_ARM: ArmBones = {
    shoulder: 'LeftShoulder',
    arm: 'LeftArm',
    forearm: 'LeftForeArm',
    hand: 'LeftHand',
};
const RIGHT_ARM: ArmBones = {
    shoulder: 'RightShoulder',
    arm: 'RightArm',
    forearm: 'RightForeArm',
    hand: 'RightHand',
};

/** Relaxed arms-down posture (avatar LEFT arm, +X side). Right arm is mirrored. */
const RELAXED_ARM = {
    shoulder: { x: 0, y: 0, z: -0.04 },
    arm: { x: -0.05, y: 0, z: -0.28 },
    forearm: { x: -0.12, y: 0, z: 0.06 },
    hand: { x: 0, y: 0, z: 0.05 },
};

/** Pointing pose (avatar LEFT arm): extended outward toward the map and slightly forward. */
const POINT_ARM = {
    shoulder: { x: 0, y: 0, z: 0.04 },
    arm: { x: -0.25, y: 0, z: 0.92 },
    forearm: { x: -0.1, y: 0, z: 0.15 },
    hand: { x: 0, y: 0, z: 0.08 },
};

/** Greeting wave pose (written for LEFT arm convention, mirrored onto avatar's RIGHT arm). */
const WAVE_ARM = {
    shoulder: { x: 0, y: 0, z: 0.08 },
    arm: { x: -0.22, y: 0, z: 1.15 },
    forearm: { x: -0.25, y: 0, z: 1.25 },
    hand: { x: 0, y: 0, z: 0.1 },
};

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

export class AvatarAnimationController {
    private interaction: AvatarInteractionState = 'idle';
    private mapSide: MapSide;
    private time = 0;

    private activeGesture: ActiveGesture | null = null;
    private gestureClock = 0; // seconds since the active gesture was (re)triggered
    private gestureHold = 0;
    private waveWeight = 0;
    private pointWeight = 0;
    private waveVelocity = 0;
    private pointVelocity = 0;
    private pulse = 0;
    private lastEventId: string | null = null;

    private readonly interactionWeights: Record<AvatarInteractionState, number> = {
        idle: 1,
        listening: 0,
        thinking: 0,
        speaking: 0,
        guiding: 0,
    };
    private readonly interactionVelocities: Record<AvatarInteractionState, number> = {
        idle: 0,
        listening: 0,
        thinking: 0,
        speaking: 0,
        guiding: 0,
    };

    private speechLevel: number | null = null;
    private mouth = 0;

    private readonly frame: AvatarFrame = {
        pose: createPose(),
        morphs: { mouthOpen: 0, mouthSmile: 0 },
    };

    constructor(options?: { mapSide?: MapSide }) {
        this.mapSide = options?.mapSide ?? 'right';
    }

    // ------------------------------------------------------------------ inputs

    setInteractionState(state: AvatarInteractionState): void {
        this.interaction = state;
    }

    setMapSide(side: MapSide): void {
        this.mapSide = side;
    }

    /**
     * Future audio-driven lip-sync hook: pass a 0..1 loudness each frame, or
     * null to release the mouth. Not wired to any audio source yet.
     */
    setSpeechLevel(level: number | null): void {
        this.speechLevel = level === null ? null : clamp01(level);
    }

    /**
     * Start (or restart) a gesture. Returns false when the call is ignored.
     *  - 'none' releases whatever gesture is playing.
     *  - A repeated eventId is ignored (idempotent store notifications).
     *  - A new eventId always retriggers, even for the same gesture kind, and
     *    interrupts any other gesture with a smooth cross-fade.
     */
    trigger(gesture: Gesture, eventId: string | null = null): boolean {
        if (eventId !== null && eventId === this.lastEventId) {
            return false;
        }
        if (eventId !== null) {
            this.lastEventId = eventId;
        }
        if (gesture === 'none') {
            this.release();
            return true;
        }
        if (this.activeGesture !== gesture) {
            this.activeGesture = gesture;
        }
        this.gestureClock = 0;
        this.gestureHold = gesture === 'wave' ? WAVE_HOLD_SECONDS : POINT_HOLD_SECONDS;
        this.pulse = 1;
        return true;
    }

    /** Smoothly return to the interaction-state pose. */
    release(): void {
        this.activeGesture = null;
    }

    // ------------------------------------------------------------------ update

    update(dtSeconds: number): AvatarFrame {
        const dt = Math.min(Math.max(dtSeconds, 0), MAX_FRAME_DT);
        this.time += dt;
        this.gestureClock += dt;

        if (this.activeGesture && this.gestureClock > this.gestureHold) {
            this.activeGesture = null;
        }

        // Gesture weights cross-fade toward their targets.
        const waveTarget = this.activeGesture === 'wave' ? 1 : 0;
        const pointTarget = this.activeGesture === 'point' ? 1 : 0;
        [this.waveWeight, this.waveVelocity] = this.dampGesture(this.waveWeight, waveTarget, this.waveVelocity, dt);
        [this.pointWeight, this.pointVelocity] = this.dampGesture(this.pointWeight, pointTarget, this.pointVelocity, dt);
        this.pulse *= Math.exp(-PULSE_DECAY * dt);

        // Interaction weights cross-fade; only the current state targets 1.
        for (const state of STATES) {
            const target = state === this.interaction ? 1 : 0;
            const [value, velocity] = smoothDamp(
                this.interactionWeights[state],
                target,
                this.interactionVelocities[state],
                INTERACTION_SMOOTH_TIME,
                dt
            );
            this.interactionWeights[state] = value;
            this.interactionVelocities[state] = velocity;
        }

        this.composePose();
        this.composeMorphs(dt);
        return this.frame;
    }

    getDebugSnapshot(): AvatarDebugSnapshot {
        return {
            interaction: this.interaction,
            activeGesture: this.activeGesture,
            gestureWeights: { wave: this.waveWeight, point: this.pointWeight },
            interactionWeights: { ...this.interactionWeights },
            pulse: this.pulse,
            lastEventId: this.lastEventId,
            time: this.time,
        };
    }

    // ------------------------------------------------------------------ internals

    private dampGesture(
        current: number,
        target: number,
        velocity: number,
        dt: number
    ): [number, number] {
        const smoothTime = target > current ? GESTURE_IN_SMOOTH_TIME : GESTURE_OUT_SMOOTH_TIME;
        const [value, nextVelocity] = smoothDamp(current, target, velocity, smoothTime, dt);
        // Gesture weights are blend factors: never overshoot outside [0, 1].
        const clamped = clamp01(value);
        return [clamped, clamped === value ? nextVelocity : 0];
    }

    /** +1 when the map is on the viewer's right, -1 when on the viewer's left. */
    private get side(): 1 | -1 {
        return this.mapSide === 'right' ? 1 : -1;
    }

    private composePose(): void {
        const pose = this.frame.pose;
        const t = this.time;
        const w = this.interactionWeights;
        resetPose(pose);

        // ---- Relaxed rest posture (arms down, slight elbow bend) -----------
        this.applyArm(pose, LEFT_ARM, RELAXED_ARM, false);
        this.applyArm(pose, RIGHT_ARM, RELAXED_ARM, true);

        // ---- Idle: breathing + slow natural drift --------------------------
        const breath = Math.sin((t / 4.4) * TAU);
        add(pose, 'Spine', 0.006 * breath, 0, 0);
        add(pose, 'Spine1', 0.012 * breath, 0, 0);
        add(pose, 'Spine2', 0.016 * breath, 0, 0);
        add(pose, 'LeftShoulder', 0, 0, 0.012 * breath);
        add(pose, 'RightShoulder', 0, 0, -0.012 * breath);

        const driftYaw = 0.05 * Math.sin((t / 7.3) * TAU) + 0.025 * Math.sin((t / 3.1) * TAU + 1.3);
        const driftPitch = 0.02 * Math.sin((t / 5.1) * TAU + 0.6);
        const driftRoll = 0.015 * Math.sin((t / 8.7) * TAU + 2.1);
        add(pose, 'Neck', driftPitch * 0.5, driftYaw * 0.5, driftRoll * 0.5);
        add(pose, 'Head', driftPitch, driftYaw, driftRoll);
        add(pose, 'Spine2', 0, driftYaw * 0.25, 0);
        add(pose, 'Hips', 0, 0, 0.008 * Math.sin((t / 6.2) * TAU));

        // ---- Interaction layers --------------------------------------------
        // LISTENING: attentive lean, small head tilt, occasional micro-nods.
        const nod = Math.max(0, Math.sin((t / 2.6) * TAU)) ** 3;
        add(pose, 'Spine1', 0.04, 0, 0, w.listening);
        add(pose, 'Neck', 0.03, 0, 0.04, w.listening);
        add(pose, 'Head', 0.035 + 0.03 * nod, 0, 0.07, w.listening);

        // THINKING: eyes up and aside, slow weight shift.
        const think = Math.sin((t / 5.5) * TAU);
        add(pose, 'Head', -0.07, 0.16 * this.side + 0.03 * think, -0.05 * this.side, w.thinking);
        add(pose, 'Neck', -0.02, 0.08 * this.side, 0, w.thinking);
        add(pose, 'Spine2', 0, 0.04 * this.side, 0, w.thinking);

        // SPEAKING: gentle conversational cadence, no lip-sync here.
        const cadence = 0.5 * Math.sin((t / 1.15) * TAU) + 0.5 * Math.sin((t / 0.71) * TAU + 0.9);
        add(pose, 'Head', 0.025 * cadence, 0.03 * Math.sin((t / 1.9) * TAU), 0.015 * cadence, w.speaking);
        add(pose, 'Neck', 0.012 * cadence, 0, 0, w.speaking);
        add(pose, 'Spine2', 0.008 * cadence, 0, 0, w.speaking);
        add(pose, 'LeftForeArm', 0, -0.05 * (cadence + 1), 0, w.speaking);
        add(pose, 'RightForeArm', 0, 0.05 * (cadence + 1), 0, w.speaking);

        // GUIDING: attentive toward the map (head + upper body turn).
        add(pose, 'Head', -0.02, 0.28 * this.side, 0, w.guiding);
        add(pose, 'Neck', 0, 0.12 * this.side, 0, w.guiding);
        add(pose, 'Spine2', 0, 0.1 * this.side, 0, w.guiding);
        add(pose, 'Spine1', 0, 0.05 * this.side, 0, w.guiding);

        // ---- Gesture layers (cross-fade over the interaction pose) ---------
        if (this.pointWeight > 0.0005) {
            this.applyPoint(pose, this.pointWeight);
        }
        if (this.waveWeight > 0.0005) {
            this.applyWave(pose, this.waveWeight);
        }
    }

    private applyArm(
        pose: AvatarPose,
        bones: ArmBones,
        spec: typeof RELAXED_ARM,
        isRight: boolean
    ): void {
        const s = isRight ? mirror : (e: Euler3) => e;
        add(pose, bones.shoulder, s(spec.shoulder).x, s(spec.shoulder).y, s(spec.shoulder).z);
        add(pose, bones.arm, s(spec.arm).x, s(spec.arm).y, s(spec.arm).z);
        add(pose, bones.forearm, s(spec.forearm).x, s(spec.forearm).y, s(spec.forearm).z);
        add(pose, bones.hand, s(spec.hand).x, s(spec.hand).y, s(spec.hand).z);
    }

    private blendArm(
        pose: AvatarPose,
        bones: ArmBones,
        spec: typeof POINT_ARM,
        isRight: boolean,
        weight: number
    ): void {
        const s = isRight ? mirror : (e: Euler3) => e;
        blendToward(pose, bones.shoulder, s(spec.shoulder), weight);
        blendToward(pose, bones.arm, s(spec.arm), weight);
        blendToward(pose, bones.forearm, s(spec.forearm), weight);
        blendToward(pose, bones.hand, s(spec.hand), weight);
    }

    /**
     * POINT: the arm on the same side as the map extends toward it, the head
     * and torso turn that way, and each retrigger adds a small emphasis pulse.
     */
    private applyPoint(pose: AvatarPose, weight: number): void {
        // Map on the viewer's right == avatar's LEFT arm (+X).
        const useRightArm = this.mapSide === 'left';
        const arm = useRightArm ? RIGHT_ARM : LEFT_ARM;
        const pulse = this.pulse * weight;

        this.blendArm(pose, arm, POINT_ARM, useRightArm, weight);
        // Emphasis: arm lifts a touch and the forearm extends on each trigger.
        add(pose, arm.arm, -0.04, 0, (useRightArm ? -1 : 1) * 0.1, pulse);
        add(pose, arm.forearm, 0, 0, (useRightArm ? -1 : 1) * 0.05, pulse);

        add(pose, 'Head', -0.02 + 0.03 * pulse, 0.3 * this.side, 0, weight);
        add(pose, 'Neck', 0, 0.14 * this.side, 0, weight);
        add(pose, 'Spine2', 0, 0.14 * this.side, 0, weight);
        add(pose, 'Spine1', 0.01, 0.06 * this.side, 0, weight);
    }

    /** WAVE: right arm (viewer's left) raises, forearm sways, head tilts warmly. */
    private applyWave(pose: AvatarPose, weight: number): void {
        // Continuous clock (never reset) so retriggers/interrupts cannot pop the sway.
        const phase = (this.time / 0.5) * TAU; // ~2 Hz hand sway
        const sway = Math.sin(phase);
        const pulse = this.pulse * weight;

        this.blendArm(pose, RIGHT_ARM, WAVE_ARM, true, weight);
        add(pose, 'RightForeArm', 0, 0, -0.34 * sway, weight);
        add(pose, 'RightHand', 0, 0, -0.22 * Math.sin(phase - 0.7), weight);
        add(pose, 'RightArm', 0, 0, 0.04 * sway + 0.06 * pulse, weight);

        add(pose, 'Head', 0.02, -0.06, 0.09, weight);
        add(pose, 'Neck', 0, -0.03, 0.04, weight);
        add(pose, 'Spine2', 0, -0.05, 0, weight);
    }

    private composeMorphs(dt: number): void {
        const morphs = this.frame.morphs;
        const w = this.interactionWeights;

        // Soft resting smile; broader while greeting; warm when guiding.
        morphs.mouthSmile = clamp01(0.1 + 0.32 * this.waveWeight + 0.08 * w.guiding + 0.05 * w.listening);

        // Mouth is only driven by an explicit audio level (future lip-sync).
        const targetMouth = this.speechLevel === null ? 0 : this.speechLevel;
        this.mouth = lerp(this.mouth, targetMouth, dampFactor(MOUTH_LAMBDA, dt));
        morphs.mouthOpen = clamp01(this.mouth);
    }
}

export function createAvatarController(options?: { mapSide?: MapSide }): AvatarAnimationController {
    return new AvatarAnimationController(options);
}
