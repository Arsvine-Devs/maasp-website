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
  actions: Map<string, THREE.AnimationAction>;
  initialClipName: string | null;
  boneMap: Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>;
  savedMixerQ: Map<THREE.Bone, THREE.Quaternion>;
  springManager: VRMSpringBoneManager;
  hairSpringJoints: VRMSpringBoneJoint[];
  skirtSpringJoints: VRMSpringBoneJoint[];
  swordMount: SwordMount | null;
  fingers: FingerEntry[];
  morphMeshes: MorphEntry[];
  glowMats: LilToonMaterial[];
  flameMats: THREE.MeshBasicMaterial[];
}

function sameGrip(a: Vec3 | undefined, b: Vec3 | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function createRigUpdater(rt: RigRuntime) {
  const {
    group,
    model,
    form,
    mixer,
    actions,
    boneMap,
    savedMixerQ,
    springManager,
    hairSpringJoints,
    skirtSpringJoints,
    swordMount,
    fingers,
    morphMeshes,
    glowMats,
    flameMats,
  } = rt;

  const leftUpperArm = boneMap.get('leftUpperArm') ?? null;
  const leftLowerArm = boneMap.get('leftLowerArm') ?? null;
  const leftHand = boneMap.get('leftHand') ?? null;
  const rightUpperArm = boneMap.get('rightUpperArm') ?? null;
  const rightLowerArm = boneMap.get('rightLowerArm') ?? null;
  const rightHand = boneMap.get('rightHand') ?? null;

  const euler = new THREE.Euler();
  const deltaQ = new THREE.Quaternion();
  const windDir = new THREE.Vector3();
  const skirtTargetDir = new THREE.Vector3(0, -1, 0);
  const skirtCurDir = new THREE.Vector3(0, -1, 0);

  const displayedQ = new Map<THREE.Bone, THREE.Quaternion>();
  const targetQ = new Map<THREE.Bone, THREE.Quaternion>();
  for (const entry of boneMap.values()) {
    displayedQ.set(entry.bone, entry.bone.quaternion.clone());
    targetQ.set(entry.bone, entry.bone.quaternion.clone());
  }
  for (const f of fingers) {
    displayedQ.set(f.bone, f.bone.quaternion.clone());
    targetQ.set(f.bone, f.bone.quaternion.clone());
  }

  let activeClipName: string | null = rt.initialClipName;
  let attachedSwordSide: 'left' | 'right' | null = null;
  let attachedGrip: Vec3 | undefined = undefined;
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

    const isFirstPoseSnap = !hasAppliedPose;
    const dPose = reducedMotion || isFirstPoseSnap ? 1 : dampFactor(delta, 4.2);
    const dMix = reducedMotion || isFirstPoseSnap ? 1 : dampFactor(delta, 5.2);

    const desiredClipName =
      pose.variant.clip === null
        ? null
        : (pose.variant.clip ?? (actions.has('IdleLoop') ? 'IdleLoop' : null));
    const useClip = desiredClipName !== null && actions.has(desiredClipName);

    // Restore raw mixer track quaternions before advancing so additive overlays never accumulate.
    for (const [bone, saved] of savedMixerQ) bone.quaternion.copy(saved);

    if (useClip && desiredClipName) {
      const nextAction = actions.get(desiredClipName);
      if (nextAction) {
        nextAction.timeScale = pose.variant.clipTimeScale ?? 0.9;
        if (desiredClipName !== activeClipName) {
          const prevAction = activeClipName ? actions.get(activeClipName) : null;
          nextAction.reset().play();
          if (prevAction && prevAction !== nextAction && !isFirstPoseSnap) {
            prevAction.crossFadeTo(nextAction, 0.72, true);
          } else {
            for (const [name, act] of actions) {
              if (name !== desiredClipName) act.stop();
            }
          }
          activeClipName = desiredClipName;
        }
        mixer.update(reducedMotion ? 0 : Math.max(delta, 0));
      }
    }

    for (const [bone, saved] of savedMixerQ) saved.copy(bone.quaternion);

    const targetBones = pose.variant.bones;
    const leftIkTarget = pose.variant.leftArm;
    const rightIkTarget = pose.variant.rightArm;

    const desiredSwordSide: 'left' | 'right' = pose.variant.swordHand ?? 'right';
    if (
      swordMount &&
      (desiredSwordSide !== attachedSwordSide ||
        !sameGrip(pose.variant.swordGripEuler, attachedGrip))
    ) {
      const targetHand = boneMap.get(desiredSwordSide === 'left' ? 'leftHand' : 'rightHand')?.bone;
      if (targetHand) {
        swordMount.attachToHand(targetHand, desiredSwordSide, pose.variant.swordGripEuler);
        attachedSwordSide = desiredSwordSide;
        attachedGrip = pose.variant.swordGripEuler;
      }
    }

    // Build target local quaternions cleanly from either active mocap clip or clean rest pose.
    for (const key of MIXER_DRIVEN_KEYS) {
      const entry = boneMap.get(key);
      if (!entry) continue;
      if (leftIkTarget && LEFT_ARM_KEYS.has(key)) continue;
      if (rightIkTarget && RIGHT_ARM_KEYS.has(key)) continue;

      const qOut = targetQ.get(entry.bone);
      if (!qOut) continue;

      if (useClip) {
        qOut.copy(savedMixerQ.get(entry.bone) ?? entry.rest);
      } else {
        qOut.copy(entry.rest);
      }

      const off = targetBones[key];
      let rx = off ? off[0] : 0;
      let ry = off ? off[1] : 0;
      let rz = off ? off[2] : 0;
      if (!reducedMotion && !useClip) {
        if (key === 'spine') {
          rx += Math.sin(elapsed * 0.95) * 0.012;
          rz += Math.sin(elapsed * 0.53 + 1.1) * 0.01;
        } else if (key === 'chest') {
          rx += Math.sin(elapsed * 0.95 - 0.3) * 0.01;
          ry += Math.sin(elapsed * 0.61 + 0.4) * 0.01;
        }
      }
      if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) > 1e-4) {
        euler.set(rx, ry, rz, 'XYZ');
        deltaQ.setFromEuler(euler);
        qOut.premultiply(deltaQ);
      }
    }

    // Head and eyes: blend cleanly over mocap head rotation or rest orientation + cursor gaze.
    for (const key of DIRECT_KEYS) {
      const entry = boneMap.get(key);
      if (!entry) continue;
      const qOut = targetQ.get(entry.bone);
      if (!qOut) continue;
      const off = targetBones[key];
      let rx = off ? off[0] : 0;
      let ry = off ? off[1] : 0;
      let rz = off ? off[2] : 0;
      if (key === 'head') {
        if (!reducedMotion) {
          rx += Math.sin(elapsed * 0.37) * 0.022;
          ry += Math.sin(elapsed * 0.55) * 0.042;
          rz += Math.sin(elapsed * 0.37 + 0.9) * 0.024;
        }
        rx += pointerY * 0.08;
        ry += pointerX * 0.16;
      } else {
        rx += pointerY * 0.05;
        ry += pointerX * 0.12;
      }
      euler.set(rx, ry, rz, 'XYZ');
      deltaQ.setFromEuler(euler);
      qOut.copy(entry.rest).multiply(deltaQ);
    }

    // Copy body target poses onto skeleton momentarily so IK solves against the target spine/shoulders.
    for (const key of MIXER_DRIVEN_KEYS) {
      if (leftIkTarget && LEFT_ARM_KEYS.has(key)) continue;
      if (rightIkTarget && RIGHT_ARM_KEYS.has(key)) continue;
      const entry = boneMap.get(key);
      const qOut = targetQ.get(entry?.bone as THREE.Bone);
      if (entry && qOut) entry.bone.quaternion.copy(qOut);
    }

    const breathOffsetY = reducedMotion ? 0 : Math.sin(elapsed * 1.05) * 0.005;
    if (leftIkTarget && leftUpperArm && leftLowerArm && leftHand) {
      const s = solveTwoBoneArmIK(
        group,
        leftUpperArm.bone,
        leftLowerArm.bone,
        leftHand.bone,
        leftUpperArm.rest,
        leftLowerArm.rest,
        leftHand.rest,
        'left',
        leftIkTarget,
        breathOffsetY,
        desiredSwordSide === 'left' ? pose.variant.swordGripEuler : undefined,
      );
      targetQ.get(leftUpperArm.bone)?.copy(s.upperQ);
      targetQ.get(leftLowerArm.bone)?.copy(s.lowerQ);
      targetQ.get(leftHand.bone)?.copy(s.handQ);
    }
    if (rightIkTarget && rightUpperArm && rightLowerArm && rightHand) {
      const s = solveTwoBoneArmIK(
        group,
        rightUpperArm.bone,
        rightLowerArm.bone,
        rightHand.bone,
        rightUpperArm.rest,
        rightLowerArm.rest,
        rightHand.rest,
        'right',
        rightIkTarget,
        breathOffsetY,
        desiredSwordSide === 'right' ? pose.variant.swordGripEuler : undefined,
      );
      targetQ.get(rightUpperArm.bone)?.copy(s.upperQ);
      targetQ.get(rightLowerArm.bone)?.copy(s.lowerQ);
      targetQ.get(rightHand.bone)?.copy(s.handQ);
    }

    // Fingers: preserve real .vrma finger mocap on any side not overridden by IK.
    const leftUsesIkFinger = Boolean(leftIkTarget) || !useClip;
    const rightUsesIkFinger = Boolean(rightIkTarget) || !useClip;
    const leftCurl = leftIkTarget?.fingerCurl ?? (attachedSwordSide === 'left' ? 1.24 : 0.28);
    const rightCurl = rightIkTarget?.fingerCurl ?? (attachedSwordSide === 'right' ? 1.24 : 0.28);

    for (const f of fingers) {
      const qOut = targetQ.get(f.bone);
      if (!qOut) continue;
      if (!(f.isLeft ? leftUsesIkFinger : rightUsesIkFinger)) {
        qOut.copy(savedMixerQ.get(f.bone) ?? f.rest);
      }
    }
    if (leftUsesIkFinger || rightUsesIkFinger) {
      applyAnatomicalFingerCurl(fingers, leftCurl, rightCurl, leftUsesIkFinger, rightUsesIkFinger);
      for (const f of fingers) {
        if (f.isLeft ? leftUsesIkFinger : rightUsesIkFinger) {
          targetQ.get(f.bone)?.copy(f.bone.quaternion);
        }
      }
    }

    // Smoothly slerp all displayed bones toward their targets.
    for (const [bone, qCur] of displayedQ) {
      const qDst = targetQ.get(bone);
      if (!qDst) continue;
      const rate = useClip && !leftIkTarget && !rightIkTarget ? dMix : dPose;
      qCur.slerp(qDst, rate);
      bone.quaternion.copy(qCur);
    }
    model.updateMatrixWorld(true);

    if (isFirstPoseSnap) springManager.reset();
    if (!reducedMotion && delta > 0) {
      windDir.set(Math.sin(elapsed * 0.85) * 0.16, -1.0, Math.cos(elapsed * 0.6) * 0.1).normalize();
      for (const j of hairSpringJoints) j.settings.gravityDir.copy(windDir);

      if (skirtSpringJoints.length > 0) {
        const sw = pose.variant.skirtWind;
        if (sw) {
          skirtTargetDir.set(sw[0], sw[1], sw[2]).normalize().applyQuaternion(group.quaternion);
        } else {
          skirtTargetDir
            .set(Math.sin(elapsed * 0.72) * 0.12, -1.0, Math.cos(elapsed * 0.55) * 0.08)
            .normalize();
        }
        skirtCurDir.lerp(skirtTargetDir, dPose).normalize();
        for (const j of skirtSpringJoints) j.settings.gravityDir.copy(skirtCurDir);
      }
      springManager.update(delta);
    } else if (skirtSpringJoints.length > 0 && pose.variant.skirtWind) {
      const sw = pose.variant.skirtWind;
      skirtCurDir.set(sw[0], sw[1], sw[2]).normalize().applyQuaternion(group.quaternion);
      for (const j of skirtSpringJoints) j.settings.gravityDir.copy(skirtCurDir);
      // Settle skirt wind statically under reduced-motion or first-snap audit captures.
      for (let i = 0; i < 18; i++) springManager.update(1 / 60);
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
      dPose,
    );
    curFierce = lerpScalar(
      curFierce,
      typeof expr?.fierce === 'number' ? expr.fierce : form === 'ember' ? 0.72 : 0,
      dPose,
    );
    curSmirk = lerpScalar(
      curSmirk,
      typeof expr?.smirk === 'number' ? expr.smirk : form === 'ember' ? 0.25 : 0,
      dPose,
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
