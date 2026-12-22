import * as THREE from 'three';
import type { ArmIkTarget, Vec3 } from './types';

export type { ArmIkTarget, Vec3 };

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

export interface SwordMount {
  readonly pivot: THREE.Group;
  attachToHand: (handBone: THREE.Bone, side: 'left' | 'right', gripEuler?: Vec3) => void;
}

// Measured hand basis constants from ashley_raw.glb & ashley_ember_raw.glb.
const RIGHT_FINGER_DIR = new THREE.Vector3(-0.801, -0.598, -0.017).normalize();
const RIGHT_ACROSS_DIR = new THREE.Vector3(-0.224, -0.026, 0.974).normalize();
const RIGHT_PALM_NORMAL = new THREE.Vector3()
  .crossVectors(RIGHT_ACROSS_DIR, RIGHT_FINGER_DIR)
  .normalize();

const LEFT_FINGER_DIR = new THREE.Vector3(0.801, -0.598, -0.017).normalize();
const LEFT_ACROSS_DIR = new THREE.Vector3(0.224, -0.026, 0.974).normalize();
const LEFT_PALM_NORMAL = new THREE.Vector3()
  .crossVectors(LEFT_FINGER_DIR, LEFT_ACROSS_DIR)
  .normalize();

// Measured inward-opposing thumb fold axes (+angle wraps thumb cleanly across palm/fingers).
const RIGHT_THUMB_AXIS = new THREE.Vector3(0.926, -0.1131, 0.3601).normalize();
const LEFT_THUMB_AXIS = new THREE.Vector3(0.926, 0.1131, -0.3601).normalize();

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

// Mirrored sword-in-fist mount basis inside leftHand local space.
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

const _gripEuler = new THREE.Euler();
const _gripQ = new THREE.Quaternion();

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function applySwordGrip(
  side: 'left' | 'right',
  gripEuler: Vec3 | undefined,
  outQ: THREE.Quaternion,
): THREE.Quaternion {
  outQ.copy(side === 'left' ? SWORD_IN_LEFT_HAND_Q : SWORD_IN_RIGHT_HAND_Q);
  if (gripEuler) {
    _gripEuler.set(
      clampNum(gripEuler[0], -Math.PI, Math.PI),
      clampNum(gripEuler[1], -Math.PI, Math.PI),
      clampNum(gripEuler[2], -Math.PI, Math.PI),
      'XYZ',
    );
    _gripQ.setFromEuler(_gripEuler);
    outQ.multiply(_gripQ);
  }
  return outQ;
}

export function createSwordMount(rawSword: THREE.Object3D): SwordMount | null {
  if (!rawSword.parent) return null;

  const pivot = new THREE.Group();
  pivot.name = 'emberSwordPivot';

  // Undo converter offset [-0.045, -0.035, 0.012] and seat hilt grip at pivot origin.
  rawSword.position.set(
    rawSword.position.x + 0.045,
    rawSword.position.y + 0.035 - 0.025,
    rawSword.position.z - 0.012,
  );
  pivot.add(rawSword);

  return {
    pivot,
    attachToHand(handBone, side, gripEuler) {
      if (pivot.parent !== handBone) handBone.add(pivot);
      pivot.position.copy(side === 'left' ? LEFT_SWORD_GRIP_POS : SWORD_GRIP_POS);
      applySwordGrip(side, gripEuler, pivot.quaternion);
    },
  };
}

const _invRoot = new THREE.Matrix4();
const _rootWorldQ = new THREE.Quaternion();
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

const _srcFwdDyn = new THREE.Vector3();
const _srcUpDyn = new THREE.Vector3();
const _gripMatQ = new THREE.Quaternion();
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
const _qDesiredHand = new THREE.Quaternion();
const _forearmAxis = new THREE.Vector3();
const _twistProj = new THREE.Vector3();
const _qTwist = new THREE.Quaternion();
const _qSwing = new THREE.Quaternion();
const _qForearmTwist = new THREE.Quaternion();
const _qResidualTwist = new THREE.Quaternion();
const _qSwingClamped = new THREE.Quaternion();
const _swingAxis = new THREE.Vector3();
const _curlQ = new THREE.Quaternion();

const MAX_FOREARM_TWIST_RAD = 1.48; // ~85 deg pronation/supination on radius/ulna
const MAX_WRIST_SWING_RAD = 0.92; // ~53 deg flexion/ulnar-radial deviation
const MAX_WRIST_RESIDUAL_TWIST_RAD = 0.28; // ~16 deg residual wrist twist

function computeModelToParentQ(parent: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
  parent.getWorldQuaternion(_parentWorldQ);
  return out.copy(_parentWorldQ).invert().multiply(_rootWorldQ);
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
  upperRest: THREE.Quaternion,
  lowerRest: THREE.Quaternion,
  handRest: THREE.Quaternion,
  side: 'left' | 'right',
  target: ArmIkTarget,
  breathOffsetY = 0,
  swordGripEuler?: Vec3,
): SolvedArmPose {
  const origUpper = upperArm.quaternion.clone();
  const origLower = lowerArm.quaternion.clone();
  const origHand = hand.quaternion.clone();

  // Always solve from clean anatomical rest pose to prevent IdleLoop twist accumulation.
  upperArm.quaternion.copy(upperRest);
  lowerArm.quaternion.copy(lowerRest);
  hand.quaternion.copy(handRest);

  root.updateMatrixWorld(true);
  _invRoot.copy(root.matrixWorld).invert();
  root.getWorldQuaternion(_rootWorldQ);

  upperArm.getWorldPosition(_s).applyMatrix4(_invRoot);
  lowerArm.getWorldPosition(_e).applyMatrix4(_invRoot);
  hand.getWorldPosition(_w).applyMatrix4(_invRoot);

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

  const cosA = clampNum((l1 * l1 + d * d - l2 * l2) / Math.max(2 * l1 * d, 1e-6), -1, 1);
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

  if (upperArm.parent) {
    computeModelToParentQ(upperArm.parent, _modelToParentQ);
    _curDir.subVectors(_e, _s).normalize().applyQuaternion(_modelToParentQ);
    _dstDir.subVectors(_eTarget, _s).normalize().applyQuaternion(_modelToParentQ);
    _swingQ.setFromUnitVectors(_curDir, _dstDir);
    upperArm.quaternion.premultiply(_swingQ);
  }

  upperArm.updateMatrixWorld(true);
  lowerArm.getWorldPosition(_e).applyMatrix4(_invRoot);
  hand.getWorldPosition(_w).applyMatrix4(_invRoot);
  if (lowerArm.parent) {
    computeModelToParentQ(lowerArm.parent, _modelToParentQ);
    _curDir.subVectors(_w, _e).normalize().applyQuaternion(_modelToParentQ);
    _dstDir.subVectors(_t, _e).normalize().applyQuaternion(_modelToParentQ);
    _swingQ.setFromUnitVectors(_curDir, _dstDir);
    lowerArm.quaternion.premultiply(_swingQ);
  }

  lowerArm.updateMatrixWorld(true);
  if (hand.parent) {
    let srcFwd: THREE.Vector3;
    let srcUp: THREE.Vector3;
    if (target.aimMode === 'sword') {
      applySwordGrip(side, swordGripEuler, _gripMatQ);
      _srcFwdDyn.set(0, 1, 0).applyQuaternion(_gripMatQ).normalize();
      _srcUpDyn.set(1, 0, 0).applyQuaternion(_gripMatQ).normalize();
      srcFwd = _srcFwdDyn;
      srcUp = _srcUpDyn;
    } else {
      srcFwd = side === 'right' ? RIGHT_FINGER_DIR : LEFT_FINGER_DIR;
      srcUp = side === 'right' ? RIGHT_PALM_NORMAL : LEFT_PALM_NORMAL;
    }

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
    _qDesiredHand.setFromRotationMatrix(_mHand);

    // Swing-twist decomposition around forearm bone axis: distribute 85% axial twist to lowerArm.
    _forearmAxis.copy(hand.position);
    if (_forearmAxis.lengthSq() > 1e-8) {
      _forearmAxis.normalize();
    } else {
      _forearmAxis.set(side === 'left' ? 0.8 : -0.8, -0.6, 0).normalize();
    }

    const dot =
      _qDesiredHand.x * _forearmAxis.x +
      _qDesiredHand.y * _forearmAxis.y +
      _qDesiredHand.z * _forearmAxis.z;
    _twistProj.copy(_forearmAxis).multiplyScalar(dot);
    _qTwist.set(_twistProj.x, _twistProj.y, _twistProj.z, _qDesiredHand.w);
    if (_qTwist.lengthSq() > 1e-8) {
      _qTwist.normalize();
      if (_qTwist.w < 0) {
        _qTwist.set(-_qTwist.x, -_qTwist.y, -_qTwist.z, -_qTwist.w);
      }
    } else {
      _qTwist.identity();
    }

    // Factor qDesired = qTwist * qSwing so rotating lowerArm preserves exact wrist position.
    _qSwing.copy(_qTwist).invert().multiply(_qDesiredHand).normalize();
    if (_qSwing.w < 0) {
      _qSwing.set(-_qSwing.x, -_qSwing.y, -_qSwing.z, -_qSwing.w);
    }

    const twistSin =
      _qTwist.x * _forearmAxis.x + _qTwist.y * _forearmAxis.y + _qTwist.z * _forearmAxis.z;
    const rawTwist = 2 * Math.atan2(twistSin, _qTwist.w);
    const clampedTwist = clampNum(rawTwist, -MAX_FOREARM_TWIST_RAD, MAX_FOREARM_TWIST_RAD);
    const forearmTwist = clampedTwist * 0.85;
    const residualTwist = clampNum(
      clampedTwist - forearmTwist,
      -MAX_WRIST_RESIDUAL_TWIST_RAD,
      MAX_WRIST_RESIDUAL_TWIST_RAD,
    );

    _qForearmTwist.setFromAxisAngle(_forearmAxis, forearmTwist);
    _qResidualTwist.setFromAxisAngle(_forearmAxis, residualTwist);

    const swingW = clampNum(_qSwing.w, -1, 1);
    const swingAngle = 2 * Math.acos(swingW);
    if (swingAngle > MAX_WRIST_SWING_RAD && swingAngle > 1e-5) {
      const s = Math.sin(swingAngle * 0.5);
      _swingAxis.set(_qSwing.x / s, _qSwing.y / s, _qSwing.z / s).normalize();
      _qSwingClamped.setFromAxisAngle(_swingAxis, MAX_WRIST_SWING_RAD);
    } else {
      _qSwingClamped.copy(_qSwing);
    }

    lowerArm.quaternion.multiply(_qForearmTwist);
    hand.quaternion.copy(_qResidualTwist).multiply(_qSwingClamped);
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
  applyLeft = true,
  applyRight = true,
): void {
  for (const f of fingers) {
    if (f.isLeft ? !applyLeft : !applyRight) continue;
    const curl = f.isLeft ? leftCurl : rightCurl;
    const axis = f.isLeft ? LEFT_ACROSS_DIR : RIGHT_ACROSS_DIR;
    const sign = f.isLeft ? -1 : 1;

    if (f.isThumb) {
      const thumbAxis = f.isLeft ? LEFT_THUMB_AXIS : RIGHT_THUMB_AXIS;
      const mult = f.jointIndex === 0 ? 0.58 : f.jointIndex === 1 ? 0.42 : 0.36;
      _curlQ.setFromAxisAngle(thumbAxis, curl * mult);
    } else {
      const mult = f.jointIndex === 1 ? 0.85 : f.jointIndex === 2 ? 1.15 : 0.85;
      _curlQ.setFromAxisAngle(axis, sign * curl * mult);
    }

    f.bone.quaternion.copy(f.rest).multiply(_curlQ);
  }
}
