import * as THREE from 'three';
import type { LilToonMaterial } from '@mochiya/three-liltoon';
import type { VRMSpringBoneJoint, VRMSpringBoneManager } from '@pixiv/three-vrm-springbone';
import {
  applyAnatomicalFingerCurl,
  type FingerEntry,
  solveTwoBoneArmIK,
  type SwordMount,
} from './armIk';
import {
  type BoneKey,
  type CharacterForm,
  dampFactor,
  lerpScalar,
  type PoseVariant,
  type Vec3,
} from './types';

export interface RigPoseState {
  readonly subjectPos: Vec3;
  readonly subjectRotY: number;
  readonly subjectScale: number;
  readonly variant: PoseVariant;
}

export interface MorphEntry {
  mesh: THREE.Mesh;
  blinkIdx: number;
  smileIdx: number;
  fierceIdx: number;
  smirkIdx: number;
}

export const MIXER_DRIVEN_KEYS: readonly BoneKey[] = [
  'hips',
  'spine',
  'spine1',
  'chest',
  'neck',
  'leftShoulder',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftThigh',
  'leftKnee',
  'leftAnkle',
  'rightThigh',
  'rightKnee',
  'rightAnkle',
];

export const DIRECT_KEYS: readonly BoneKey[] = ['head', 'leftEye', 'rightEye'];
export const ALL_BONE_KEYS: readonly BoneKey[] = [...MIXER_DRIVEN_KEYS, ...DIRECT_KEYS];

const LEFT_ARM_KEYS = new Set<BoneKey>(['leftUpperArm', 'leftLowerArm', 'leftHand']);
const RIGHT_ARM_KEYS = new Set<BoneKey>(['rightUpperArm', 'rightLowerArm', 'rightHand']);

export interface RigRuntime {
  group: THREE.Group;
  model: THREE.Object3D;
  form: CharacterForm;
  mixer: THREE.AnimationMixer;
  boneMap: Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>;
  savedMixerQ: Map<BoneKey, THREE.Quaternion>;
  springManager: VRMSpringBoneManager;
  springJoints: VRMSpringBoneJoint[];
  swordMount: SwordMount | null;
  fingers: FingerEntry[];
  morphMeshes: MorphEntry[];
  glowMats: LilToonMaterial[];
  flameMats: THREE.MeshBasicMaterial[];
}

export function createRigUpdater(rt: RigRuntime) {
  const {
    group,
    model,
    form,
    mixer,
    boneMap,
    savedMixerQ,
    springManager,
    springJoints,
    swordMount,
    fingers,
    morphMeshes,
    glowMats,
    flameMats,
  } = rt;

  const leftUpperArm = boneMap.get('leftUpperArm')?.bone ?? null;
  const leftLowerArm = boneMap.get('leftLowerArm')?.bone ?? null;
  const leftHand = boneMap.get('leftHand')?.bone ?? null;
  const rightUpperArm = boneMap.get('rightUpperArm')?.bone ?? null;
  const rightLowerArm = boneMap.get('rightLowerArm')?.bone ?? null;
  const rightHand = boneMap.get('rightHand')?.bone ?? null;

  const euler = new THREE.Euler();
  const deltaQ = new THREE.Quaternion();
  const windDir = new THREE.Vector3();
  const curBoneAngles = new Map<BoneKey, [number, number, number]>();
  for (const key of ALL_BONE_KEYS) curBoneAngles.set(key, [0, 0, 0]);

  const prevLeftArmQ = {
    upper: leftUpperArm ? leftUpperArm.quaternion.clone() : new THREE.Quaternion(),
    lower: leftLowerArm ? leftLowerArm.quaternion.clone() : new THREE.Quaternion(),
    hand: leftHand ? leftHand.quaternion.clone() : new THREE.Quaternion(),
  };
  const prevRightArmQ = {
    upper: rightUpperArm ? rightUpperArm.quaternion.clone() : new THREE.Quaternion(),
    lower: rightLowerArm ? rightLowerArm.quaternion.clone() : new THREE.Quaternion(),
    hand: rightHand ? rightHand.quaternion.clone() : new THREE.Quaternion(),
  };

  let attachedSwordSide: 'left' | 'right' | null = null;
  let curLeftCurl = 0.28;
  let curRightCurl = swordMount ? 1.24 : 0.28;
  let curSmile = form === 'ember' ? 0 : 0.24;
  let curFierce = form === 'ember' ? 0.72 : 0;
  let curSmirk = form === 'ember' ? 0.25 : 0;
  let hasAppliedPose = false;

  return function update(
    elapsed: number,
    delta: number,
    pose: RigPoseState,
    pointerX: number,
    pointerY: number,
    reducedMotion: boolean,
  ): void {
    group.position.set(pose.subjectPos[0], pose.subjectPos[1], pose.subjectPos[2]);
    group.scale.setScalar(pose.subjectScale);
    group.rotation.y = pose.subjectRotY;

    // Restore pre-additive quaternions so constant PropertyMixer tracks never accumulate deltaQ.
    for (const key of MIXER_DRIVEN_KEYS) {
      const entry = boneMap.get(key);
      const saved = savedMixerQ.get(key);
      if (entry && saved) entry.bone.quaternion.copy(saved);
    }
    mixer.update(reducedMotion ? 0 : Math.max(delta, 0));
    for (const key of MIXER_DRIVEN_KEYS) {
      const entry = boneMap.get(key);
      const saved = savedMixerQ.get(key);
      if (entry && saved) saved.copy(entry.bone.quaternion);
    }

    const isFirstPoseSnap = !hasAppliedPose;
    const d = reducedMotion || isFirstPoseSnap ? 1 : dampFactor(delta, 2.8);
    const dIk = reducedMotion || isFirstPoseSnap ? 1 : dampFactor(delta, 3.6);
    const targetBones = pose.variant.bones;
    const leftIkTarget = pose.variant.leftArm;
    const rightIkTarget = pose.variant.rightArm;

    const desiredSwordSide: 'left' | 'right' = pose.variant.swordHand ?? 'right';
    if (swordMount && desiredSwordSide !== attachedSwordSide) {
      const targetHand = boneMap.get(desiredSwordSide === 'left' ? 'leftHand' : 'rightHand')?.bone;
      if (targetHand) {
        swordMount.attachToHand(targetHand, desiredSwordSide);
        attachedSwordSide = desiredSwordSide;
      }
    }

    for (const key of MIXER_DRIVEN_KEYS) {
      if (leftIkTarget && LEFT_ARM_KEYS.has(key)) continue;
      if (rightIkTarget && RIGHT_ARM_KEYS.has(key)) continue;
      const cur = curBoneAngles.get(key);
      const entry = boneMap.get(key);
      if (!cur || !entry) continue;
      const target = targetBones[key] ?? [0, 0, 0];
      cur[0] = lerpScalar(cur[0], target[0], d);
      cur[1] = lerpScalar(cur[1], target[1], d);
      cur[2] = lerpScalar(cur[2], target[2], d);

      let [rx, ry, rz] = cur;
      if (!reducedMotion) {
        if (key === 'spine') {
          rx += Math.sin(elapsed * 0.41) * 0.012;
          rz += Math.sin(elapsed * 0.53 + 1.1) * 0.014;
        } else if (key === 'chest') {
          ry += Math.sin(elapsed * 0.67 + 0.4) * 0.016;
        } else if (key === 'leftUpperArm') {
          rx += Math.sin(elapsed * 0.53 + 2.3) * 0.015;
          rz += Math.sin(elapsed * 0.41 + 0.8) * 0.014;
        } else if (key === 'rightUpperArm') {
          rx += Math.sin(elapsed * 0.67 + 1.7) * 0.015;
          rz += Math.sin(elapsed * 0.41 + 3.1) * 0.014;
        }
      }

      if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) > 1e-4) {
        euler.set(rx, ry, rz, 'XYZ');
        deltaQ.setFromEuler(euler);
        entry.bone.quaternion.premultiply(deltaQ);
      }
    }

    for (const key of DIRECT_KEYS) {
      const cur = curBoneAngles.get(key);
      const entry = boneMap.get(key);
      if (!cur || !entry) continue;
      const target = targetBones[key] ?? [0, 0, 0];
      cur[0] = lerpScalar(cur[0], target[0], d);
      cur[1] = lerpScalar(cur[1], target[1], d);
      cur[2] = lerpScalar(cur[2], target[2], d);

      let [rx, ry, rz] = cur;
      if (key === 'head') {
        if (!reducedMotion) {
          rx += Math.sin(elapsed * 0.37) * 0.025;
          ry += Math.sin(elapsed * 0.55) * 0.055;
          rz += Math.sin(elapsed * 0.37 + 0.9) * 0.032;
        }
        rx += pointerY * 0.08;
        ry += pointerX * 0.16;
      } else {
        rx += pointerY * 0.05;
        ry += pointerX * 0.12;
      }
      euler.set(rx, ry, rz, 'XYZ');
      deltaQ.setFromEuler(euler);
      entry.bone.quaternion.copy(entry.rest).multiply(deltaQ);
    }

    const breathOffsetY = reducedMotion ? 0 : Math.sin(elapsed * 1.1) * 0.006;
    if (leftIkTarget && leftUpperArm && leftLowerArm && leftHand) {
      const s = solveTwoBoneArmIK(
        group,
        leftUpperArm,
        leftLowerArm,
        leftHand,
        'left',
        leftIkTarget,
        breathOffsetY,
      );
      prevLeftArmQ.upper.slerp(s.upperQ, dIk);
      prevLeftArmQ.lower.slerp(s.lowerQ, dIk);
      prevLeftArmQ.hand.slerp(s.handQ, dIk);
      leftUpperArm.quaternion.copy(prevLeftArmQ.upper);
      leftLowerArm.quaternion.copy(prevLeftArmQ.lower);
      leftHand.quaternion.copy(prevLeftArmQ.hand);
    }
    if (rightIkTarget && rightUpperArm && rightLowerArm && rightHand) {
      const s = solveTwoBoneArmIK(
        group,
        rightUpperArm,
        rightLowerArm,
        rightHand,
        'right',
        rightIkTarget,
        breathOffsetY,
      );
      prevRightArmQ.upper.slerp(s.upperQ, dIk);
      prevRightArmQ.lower.slerp(s.lowerQ, dIk);
      prevRightArmQ.hand.slerp(s.handQ, dIk);
      rightUpperArm.quaternion.copy(prevRightArmQ.upper);
      rightLowerArm.quaternion.copy(prevRightArmQ.lower);
      rightHand.quaternion.copy(prevRightArmQ.hand);
    }
    model.updateMatrixWorld(true);

    curLeftCurl = lerpScalar(
      curLeftCurl,
      leftIkTarget?.fingerCurl ?? (attachedSwordSide === 'left' ? 1.24 : 0.28),
      dIk,
    );
    curRightCurl = lerpScalar(
      curRightCurl,
      rightIkTarget?.fingerCurl ?? (attachedSwordSide === 'right' ? 1.24 : 0.28),
      dIk,
    );
    applyAnatomicalFingerCurl(fingers, curLeftCurl, curRightCurl);

    if (isFirstPoseSnap) springManager.reset();
    if (!reducedMotion && delta > 0) {
      windDir.set(Math.sin(elapsed * 0.85) * 0.16, -1.0, Math.cos(elapsed * 0.6) * 0.1).normalize();
      for (const j of springJoints) j.settings.gravityDir.copy(windDir);
      springManager.update(delta);
    }

    if (flameMats.length > 0) {
      const op = reducedMotion
        ? 0.9
        : 0.76 + 0.22 * Math.sin(elapsed * 7.3) * Math.sin(elapsed * 3.1);
      for (const fm of flameMats) fm.opacity = op;
    }
    if (glowMats.length > 0) {
      const pulse = reducedMotion ? 0.92 : 0.84 + 0.16 * Math.sin(elapsed * 2.1);
      for (const gm of glowMats) gm.setProperty('_EmissionBlend', pulse);
    }

    let blink = 0;
    if (!reducedMotion && elapsed > 0.9) {
      const cycleIdx = Math.floor((elapsed - 0.9) / 4.2);
      const local = (elapsed - 0.9) % 4.2;
      if (local < 0.16) blink = Math.sin((local / 0.16) * Math.PI);
      else if (cycleIdx % 3 === 1 && local >= 0.24 && local < 0.39) {
        blink = Math.sin(((local - 0.24) / 0.15) * Math.PI) * 0.88;
      }
    }

    const expr = pose.variant.expression;
    const pointerBoost = reducedMotion ? 0 : Math.min(Math.hypot(pointerX, pointerY) * 0.12, 0.12);
    const fallbackSmile = reducedMotion
      ? 0.28
      : 0.2 + (Math.sin(elapsed * 0.62) * 0.5 + 0.5) * 0.24 + pointerBoost;
    curSmile = lerpScalar(
      curSmile,
      typeof expr?.smile === 'number'
        ? expr.smile
        : form === 'ember'
          ? 0
          : Math.min(fallbackSmile, 0.58),
      d,
    );
    curFierce = lerpScalar(
      curFierce,
      typeof expr?.fierce === 'number' ? expr.fierce : form === 'ember' ? 0.72 : 0,
      d,
    );
    curSmirk = lerpScalar(
      curSmirk,
      typeof expr?.smirk === 'number' ? expr.smirk : form === 'ember' ? 0.25 : 0,
      d,
    );
    hasAppliedPose = true;

    for (const entry of morphMeshes) {
      const inf = entry.mesh.morphTargetInfluences;
      if (!inf) continue;
      if (entry.blinkIdx >= 0 && inf.length > entry.blinkIdx) inf[entry.blinkIdx] = blink;
      if (entry.smileIdx >= 0 && inf.length > entry.smileIdx)
        inf[entry.smileIdx] = Math.min(Math.max(curSmile, 0), 1);
      if (entry.fierceIdx >= 0 && inf.length > entry.fierceIdx)
        inf[entry.fierceIdx] = Math.min(Math.max(curFierce, 0), 1);
      if (entry.smirkIdx >= 0 && inf.length > entry.smirkIdx)
        inf[entry.smirkIdx] = Math.min(Math.max(curSmirk, 0), 1);
    }
  };
}
