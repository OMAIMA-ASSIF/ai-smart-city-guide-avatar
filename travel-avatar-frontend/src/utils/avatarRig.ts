import * as THREE from 'three';
import {
    AVATAR_BONES,
    type AvatarBone,
    type AvatarFrame,
} from './avatarAnimation';

/**
 * Applies AvatarFrame offsets to a loaded avatar skeleton.
 *
 * Every frame each driven bone is set to:
 *     quaternion = restLocal * (restWorld^-1 * R * restWorld)
 * where R is the offset expressed in the avatar's model-space axes. This is
 * recomputed from the cached REST transform each time, so rotations never
 * accumulate, and the offset composes hierarchically like normal FK.
 */

export interface AvatarRig {
    /** Bones found on the model, keyed by name. */
    readonly bones: ReadonlyMap<AvatarBone, THREE.Bone>;
    apply(frame: AvatarFrame): void;
    /** Restore every driven bone and morph to its original value. */
    resetToRest(): void;
}

interface DrivenBone {
    bone: THREE.Object3D;
    restLocal: THREE.Quaternion;
    restWorld: THREE.Quaternion;
    restWorldInv: THREE.Quaternion;
}

export function createAvatarRig(root: THREE.Object3D): AvatarRig {
    root.updateWorldMatrix(true, true);
    const rootWorldInv = root.getWorldQuaternion(new THREE.Quaternion()).invert();

    const driven = new Map<AvatarBone, DrivenBone>();
    const wanted = new Set<string>(AVATAR_BONES);

    root.traverse((object) => {
        if (!wanted.has(object.name) || driven.has(object.name as AvatarBone)) return;
        const restWorld = object
            .getWorldQuaternion(new THREE.Quaternion())
            .premultiply(rootWorldInv);
        driven.set(object.name as AvatarBone, {
            bone: object,
            restLocal: object.quaternion.clone(),
            restWorld,
            restWorldInv: restWorld.clone().invert(),
        });
    });

    // Meshes exposing the mouth morph targets (head, teeth, eyes share them).
    const morphMeshes: THREE.Mesh[] = [];
    root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
            if ('mouthOpen' in mesh.morphTargetDictionary || 'mouthSmile' in mesh.morphTargetDictionary) {
                morphMeshes.push(mesh);
            }
        }
        const skinned = object as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh) {
            // Posed arms can leave the bind-pose bounding sphere.
            skinned.frustumCulled = false;
        }
    });

    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const offset = new THREE.Quaternion();
    const local = new THREE.Quaternion();

    function setMorph(name: 'mouthOpen' | 'mouthSmile', value: number): void {
        for (const mesh of morphMeshes) {
            const index = mesh.morphTargetDictionary?.[name];
            if (index !== undefined && mesh.morphTargetInfluences) {
                mesh.morphTargetInfluences[index] = value;
            }
        }
    }

    return {
        bones: new Map(
            Array.from(driven.entries())
                .filter(([, d]) => (d.bone as THREE.Bone).isBone)
                .map(([name, d]) => [name, d.bone as THREE.Bone])
        ),

        apply(frame) {
            for (const [name, d] of driven) {
                const e = frame.pose[name];
                euler.set(e.x, e.y, e.z, 'XYZ');
                offset.setFromEuler(euler);
                // Express the model-space offset in the bone's own rest frame.
                local.copy(d.restWorldInv).multiply(offset).multiply(d.restWorld);
                d.bone.quaternion.copy(d.restLocal).multiply(local);
            }
            setMorph('mouthOpen', frame.morphs.mouthOpen);
            setMorph('mouthSmile', frame.morphs.mouthSmile);
        },

        resetToRest() {
            for (const d of driven.values()) {
                d.bone.quaternion.copy(d.restLocal);
            }
            setMorph('mouthOpen', 0);
            setMorph('mouthSmile', 0);
        },
    };
}

// ---------------------------------------------------------------------------
// Scene helpers shared by the web and native renderers
// ---------------------------------------------------------------------------

/** Camera framing: head, shoulders and both arms for a ~1.87 m avatar. */
export const AVATAR_FRAMING = {
    fov: 28,
    targetY: 1.2,
    halfHeight: 0.82,
    halfWidth: 0.92,
} as const;

export function frameAvatarCamera(camera: THREE.PerspectiveCamera, aspect: number): void {
    const { fov, targetY, halfHeight, halfWidth } = AVATAR_FRAMING;
    const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const distance = Math.max(halfHeight / tanHalf, halfWidth / (tanHalf * safeAspect));
    camera.fov = fov;
    camera.aspect = safeAspect;
    camera.near = 0.1;
    camera.far = 50;
    camera.position.set(0, targetY + 0.06, distance);
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();
}

/** Soft, balanced three-point lighting with a cool rim to match the app's palette. */
export function addAvatarLights(scene: THREE.Scene): void {
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4663, 1.25));

    const key = new THREE.DirectionalLight(0xfff1e0, 1.9);
    key.position.set(1.8, 2.8, 3.2);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.7);
    fill.position.set(-2.4, 1.6, 2.2);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rim.position.set(0, 2.2, -3);
    scene.add(rim);
}

/** Dispose geometries, materials and textures of a loaded model. */
export function disposeObject(root: THREE.Object3D): void {
    root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
            if (!material) continue;
            for (const value of Object.values(material as unknown as Record<string, unknown>)) {
                if (value && (value as THREE.Texture).isTexture) {
                    (value as THREE.Texture).dispose();
                }
            }
            material.dispose();
        }
    });
}
