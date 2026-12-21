import * as THREE from 'three';
import type { Vec3 } from './posePresets';

export interface ArmIkTarget {
  /** Desired wrist position in character-root local meters (+X = char left, +Y = up from feet, +Z = forward). */
  readonly wrist: Vec3;
  /** Elbow pole hint in character-root local meters (keeps elbow bending anatomically). */
  readonly elbowPole: Vec3;
  /** Desired direction of fingerDir ('hand') or fixed sword blade +Y ('sword') in character-root space. */
  readonly handAim: Vec3;
  /** Desired palmNormal ('hand') or sword crossguard/edge +X ('sword') hint in character-root space. */
  readonly handUp: Vec3;
  readonly aimMode: 'hand' | 'sword';
  /** Anatomical finger curl around pinky->index axis: ~0.28 relaxed, ~0.50 soft cup, ~1.22 tight sword fist. */
  readonly fingerCurl: number;
}

export interface FingerEntry {
  bone: THREE.Bone;
  rest: THREE.Quaternion;
  isLeft: boolean;
  isThumb: boolean;
  jointIndex: number; // 0/1/2 for thumb, 1/2/3 for index..pinky
}

export interface SolvedArmPose {
  upperQ: THREE.Quaternion;
  lowerQ: THREE.Quaternion;
  handQ: THREE.Quaternion;
}

// Measured exact hand basis constants from ashley_raw.glb & ashley_ember_raw.glb.
const RIGHT_FINGER_DIR = new THREE.Vector3(-0.801, -0.598, -0.017).normalize();
const RIGHT_ACROSS_DIR = new THREE.Vector3(-0.224, -0.026, 0.974).normalize(); // pinky -> index
const RIGHT_PALM_NORMAL = new THREE.Vector3()
  .crossVectors(RIGHT_ACROSS_DIR, RIGHT_FINGER_DIR)
  .normalize();

const LEFT_FINGER_DIR = new THREE.Vector3(0.801, -0.598, -0.017).normalize();
const LEFT_ACROSS_DIR = new THREE.Vector3(0.224, -0.026, 0.974).normalize(); // pinky -> index
const LEFT_PALM_NORMAL = new THREE.Vector3()
  .crossVectors(LEFT_FINGER_DIR, LEFT_ACROSS_DIR)
  .normalize();

const RIGHT_THUMB_AXIS = new THREE.Vector3(0.2, 0.9, 0.3).normalize();
const LEFT_THUMB_AXIS = new THREE.Vector3(-0.2, 0.9, 0.3).normalize();

// Rigid sword-in-fist mount basis inside rightHand local space.
const SWORD_GRIP_POS = new THREE.Vector3(-0.057, -0.06, 0.005);
const SWORD_LOCAL_BLADE_DIR = new THREE.Vector3()
  .copy(RIGHT_ACROSS_DIR)
  .multiplyScalar(0.94)
  .addScaledVector(RIGHT_FINGER_DIR, 0.34)
  .normalize();
const SWORD_LOCAL_EDGE_DIR = new THREE.Vector3()
  .copy(RIGHT_FINGER_DIR)
  .addScaledVector(SWORD_LOCAL_BLADE_DIR, -RIGHT_FINGER_DIR.dot(SWORD_LOCAL_BLADE_DIR))
  .normalize();
const SWORD_LOCAL_FLAT_DIR = new THREE.Vector3()
  .crossVectors(SWORD_LOCAL_EDGE_DIR, SWORD_LOCAL_BLADE_DIR)
  .normalize();
const SWORD_IN_RIGHT_HAND_Q = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(SWORD_LOCAL_EDGE_DIR, SWORD_LOCAL_BLADE_DIR, SWORD_LOCAL_FLAT_DIR),
);

// Rigid mirrored sword-in-fist mount basis inside leftHand local space.
const LEFT_SWORD_GRIP_POS = new THREE.Vector3(0.057, -0.06, 0.005);
const LEFT_SWORD_LOCAL_BLADE_DIR = new THREE.Vector3()
  .copy(LEFT_ACROSS_DIR)
  .multiplyScalar(0.94)
  .addScaledVector(LEFT_FINGER_DIR, 0.34)
  .normalize();
const LEFT_SWORD_LOCAL_EDGE_DIR = new THREE.Vector3()
  .copy(LEFT_FINGER_DIR)
  .addScaledVector(LEFT_SWORD_LOCAL_BLADE_DIR, -LEFT_FINGER_DIR.dot(LEFT_SWORD_LOCAL_BLADE_DIR))
  .normalize();
const LEFT_SWORD_LOCAL_FLAT_DIR = new THREE.Vector3()
  .crossVectors(LEFT_SWORD_LOCAL_EDGE_DIR, LEFT_SWORD_LOCAL_BLADE_DIR)
  .normalize();
const SWORD_IN_LEFT_HAND_Q = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    LEFT_SWORD_LOCAL_EDGE_DIR,
    LEFT_SWORD_LOCAL_BLADE_DIR,
    LEFT_SWORD_LOCAL_FLAT_DIR,
  ),
);

export interface SwordMount {
  readonly pivot: THREE.Group;
  attachToHand: (handBone: THREE.Bone, side: 'left' | 'right') => void;
}

export function createSwordMount(rawSword: THREE.Object3D): SwordMount | null {
  if (!rawSword.parent) return null;

  const pivot = new THREE.Group();
  pivot.name = 'emberSwordPivot';

  // Undo dummy conversion offset [-0.045, -0.035, 0.012] and seat hilt grip at pivot origin.
  rawSword.position.set(
    rawSword.position.x + 0.045,
    rawSword.position.y + 0.035 - 0.025,
    rawSword.position.z - 0.012,
  );
  pivot.add(rawSword);

  return {
    pivot,
    attachToHand(handBone, side) {
      handBone.add(pivot);
      if (side === 'left') {
        pivot.position.copy(LEFT_SWORD_GRIP_POS);
        pivot.quaternion.copy(SWORD_IN_LEFT_HAND_Q);
      } else {
        pivot.position.copy(SWORD_GRIP_POS);
        pivot.quaternion.copy(SWORD_IN_RIGHT_HAND_Q);
      }
    },
  };
}

// Reusable scratch math objects to keep per-frame allocations at zero.
const _invModel = new THREE.Matrix4();
const _modelWorldQ = new THREE.Quaternion();
const _parentWorldQ = new THREE.Quaternion();
const _modelToParentQ = new THREE.Quaternion();
const _swingQ = new THREE.Quaternion();

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _w = new THREE.Vector3();
const _t = new THREE.Vector3();
const _st = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _poleVec = new THREE.Vector3();
const _bendDir = new THREE.Vector3();
const _eTarget = new THREE.Vector3();
const _curDir = new THREE.Vector3();
const _dstDir = new THREE.Vector3();

const _srcUpOrth = new THREE.Vector3();
const _srcSide = new THREE.Vector3();
const _dstFwd = new THREE.Vector3();
const _dstUp = new THREE.Vector3();
const _dstUpOrth = new THREE.Vector3();
const _dstSide = new THREE.Vector3();
const _mSrc = new THREE.Matrix4();
const _mSrcT = new THREE.Matrix4();
const _mDst = new THREE.Matrix4();
const _mHand = new THREE.Matrix4();
const _curlQ = new THREE.Quaternion();

function computeModelToParentQ(parent: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
  parent.getWorldQuaternion(_parentWorldQ);
  return out.copy(_parentWorldQ).invert().multiply(_modelWorldQ);
}

function orthonormalizeUp(fwd: THREE.Vector3, upHint: THREE.Vector3, out: THREE.Vector3): void {
  out.copy(upHint).addScaledVector(fwd, -upHint.dot(fwd));
  if (out.lengthSq() < 1e-6) {
    if (Math.abs(fwd.y) < 0.9) {
      out.set(0, 1, 0);
    } else {
      out.set(0, 0, 1);
    }
    out.addScaledVector(fwd, -out.dot(fwd));
  }
  out.normalize();
}

export function solveTwoBoneArmIK(
  root: THREE.Object3D,
  upperArm: THREE.Bone,
  lowerArm: THREE.Bone,
  hand: THREE.Bone,
  side: 'left' | 'right',
  target: ArmIkTarget,
  breathOffsetY = 0,
): SolvedArmPose {
  const origUpper = upperArm.quaternion.clone();
  const origLower = lowerArm.quaternion.clone();
  const origHand = hand.quaternion.clone();

  root.updateMatrixWorld(true);
  _invModel.copy(root.matrixWorld).invert();
  root.getWorldQuaternion(_modelWorldQ);

  upperArm.getWorldPosition(_s).applyMatrix4(_invModel);
  lowerArm.getWorldPosition(_e).applyMatrix4(_invModel);
  hand.getWorldPosition(_w).applyMatrix4(_invModel);

  const l1 = _e.distanceTo(_s);
  const l2 = _w.distanceTo(_e);
  const maxReach = Math.max(0.08, (l1 + l2) * 0.996);

  _t.set(target.wrist[0], target.wrist[1] + breathOffsetY, target.wrist[2]);
  _st.subVectors(_t, _s);
  const rawDist = _st.length();
  const d = Math.min(Math.max(rawDist, 0.08), maxReach);
  if (rawDist > 1e-6) {
    _dir.copy(_st).multiplyScalar(1 / rawDist);
  } else {
    _dir.set(0, -1, 0);
  }
  _t.copy(_s).addScaledVector(_dir, d);

  // Law of Cosines in the (S, T, elbowPole) plane.
  const cosA = Math.min(Math.max((l1 * l1 + d * d - l2 * l2) / Math.max(2 * l1 * d, 1e-6), -1), 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  _poleVec.set(target.elbowPole[0], target.elbowPole[1], target.elbowPole[2]).sub(_s);
  _bendDir.copy(_poleVec).addScaledVector(_dir, -_poleVec.dot(_dir));
  if (_bendDir.lengthSq() < 1e-6) {
    _bendDir.set(side === 'right' ? -1 : 1, 0, -0.3);
    _bendDir.addScaledVector(_dir, -_bendDir.dot(_dir));
  }
  _bendDir.normalize();

  _eTarget
    .copy(_s)
    .addScaledVector(_dir, l1 * cosA)
    .addScaledVector(_bendDir, l1 * sinA);

  // Step 1: Swing upperArm toward E_target in upperArm.parent space.
  if (upperArm.parent) {
    computeModelToParentQ(upperArm.parent, _modelToParentQ);
    _curDir.subVectors(_e, _s).normalize().applyQuaternion(_modelToParentQ);
    _dstDir.subVectors(_eTarget, _s).normalize().applyQuaternion(_modelToParentQ);
    _swingQ.setFromUnitVectors(_curDir, _dstDir);
    upperArm.quaternion.premultiply(_swingQ);
  }

  // Step 2: Swing lowerArm toward clamped wrist target T in lowerArm.parent space.
  upperArm.updateMatrixWorld(true);
  lowerArm.getWorldPosition(_e).applyMatrix4(_invModel);
  hand.getWorldPosition(_w).applyMatrix4(_invModel);
  if (lowerArm.parent) {
    computeModelToParentQ(lowerArm.parent, _modelToParentQ);
    _curDir.subVectors(_w, _e).normalize().applyQuaternion(_modelToParentQ);
    _dstDir.subVectors(_t, _e).normalize().applyQuaternion(_modelToParentQ);
    _swingQ.setFromUnitVectors(_curDir, _dstDir);
    lowerArm.quaternion.premultiply(_swingQ);
  }

  // Step 3: Orient hand (or mounted sword basis) cleanly via SO(3) basis alignment.
  lowerArm.updateMatrixWorld(true);
  if (hand.parent) {
    const srcFwd =
      target.aimMode === 'sword'
        ? side === 'left'
          ? LEFT_SWORD_LOCAL_BLADE_DIR
          : SWORD_LOCAL_BLADE_DIR
        : side === 'right'
          ? RIGHT_FINGER_DIR
          : LEFT_FINGER_DIR;
    const srcUp =
      target.aimMode === 'sword'
        ? side === 'left'
          ? LEFT_SWORD_LOCAL_EDGE_DIR
          : SWORD_LOCAL_EDGE_DIR
        : side === 'right'
          ? RIGHT_PALM_NORMAL
          : LEFT_PALM_NORMAL;

    orthonormalizeUp(srcFwd, srcUp, _srcUpOrth);
    _srcSide.crossVectors(srcFwd, _srcUpOrth).normalize();
    _mSrc.makeBasis(srcFwd, _srcUpOrth, _srcSide);

    computeModelToParentQ(hand.parent, _modelToParentQ);
    _dstFwd
      .set(target.handAim[0], target.handAim[1], target.handAim[2])
      .applyQuaternion(_modelToParentQ)
      .normalize();
    _dstUp
      .set(target.handUp[0], target.handUp[1], target.handUp[2])
      .applyQuaternion(_modelToParentQ);
    orthonormalizeUp(_dstFwd, _dstUp, _dstUpOrth);
    _dstSide.crossVectors(_dstFwd, _dstUpOrth).normalize();
    _mDst.makeBasis(_dstFwd, _dstUpOrth, _dstSide);

    _mSrcT.copy(_mSrc).transpose();
    _mHand.multiplyMatrices(_mDst, _mSrcT);
    hand.quaternion.setFromRotationMatrix(_mHand);
  }

  const upperQ = upperArm.quaternion.clone();
  const lowerQ = lowerArm.quaternion.clone();
  const handQ = hand.quaternion.clone();

  upperArm.quaternion.copy(origUpper);
  lowerArm.quaternion.copy(origLower);
  hand.quaternion.copy(origHand);
  upperArm.updateMatrixWorld(true);

  return { upperQ, lowerQ, handQ };
}

export function applyAnatomicalFingerCurl(
  fingers: readonly FingerEntry[],
  leftCurl: number,
  rightCurl: number,
): void {
  for (const f of fingers) {
    const curl = f.isLeft ? leftCurl : rightCurl;
    const axis = f.isLeft ? LEFT_ACROSS_DIR : RIGHT_ACROSS_DIR;
    const sign = f.isLeft ? -1 : 1;

    if (f.isThumb) {
      if (f.jointIndex === 0) {
        const thumbAxis = f.isLeft ? LEFT_THUMB_AXIS : RIGHT_THUMB_AXIS;
        _curlQ.setFromAxisAngle(thumbAxis, -sign * curl * 0.55);
      } else {
        _curlQ.setFromAxisAngle(axis, sign * curl * 0.55);
      }
    } else {
      const mult = f.jointIndex === 1 ? 0.85 : f.jointIndex === 2 ? 1.15 : 0.85;
      _curlQ.setFromAxisAngle(axis, sign * curl * mult);
    }

    f.bone.quaternion.copy(f.rest).multiply(_curlQ);
  }
}
