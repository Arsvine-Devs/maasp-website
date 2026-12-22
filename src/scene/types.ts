export type PosePresetId = 'hero' | 'modules' | 'interface' | 'download';

export type CharacterForm = 'normal' | 'ember';

export type SceneIndex = 0 | 1 | 2 | 3;

export type Vec3 = readonly [number, number, number];

export type BoneKey =
  | 'hips'
  | 'spine'
  | 'spine1'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftEye'
  | 'rightEye'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftThigh'
  | 'leftKnee'
  | 'leftAnkle'
  | 'rightThigh'
  | 'rightKnee'
  | 'rightAnkle';

export type BonePose = Partial<Record<BoneKey, Vec3>>;

export interface ArmIkTarget {
  /** Desired wrist position in character-root local meters (+X = char left, +Y = up from feet, +Z = forward). */
  readonly wrist: Vec3;
  /** Elbow pole hint in character-root local meters. */
  readonly elbowPole: Vec3;
  /** Desired direction of fingerDir ('hand') or fixed sword blade +Y ('sword') in character-root space. */
  readonly handAim: Vec3;
  /** Desired palmNormal ('hand') or sword crossguard/edge +X ('sword') hint in character-root space. */
  readonly handUp: Vec3;
  readonly aimMode: 'hand' | 'sword';
  /** Anatomical finger curl around pinky->index axis (~0.28 relaxed, ~0.50 cup, ~1.22 sword fist). */
  readonly fingerCurl: number;
}

export interface PoseVariant {
  /** Named .vrma clip from GLB, or null for clean rest-based reference pose with zero IdleLoop fighting. */
  readonly clip?: string | null;
  readonly clipTimeScale?: number;
  readonly bones: BonePose;
  readonly leftArm?: ArmIkTarget;
  readonly rightArm?: ArmIkTarget;
  readonly swordHand?: 'left' | 'right';
  /** Optional ergonomic local Euler adjustment (clamped ±0.5 rad) on sword pivot inside the hand. */
  readonly swordGripEuler?: Vec3;
  /** Optional character-local wind/gravity override for Ember skirt spring chains (e.g. kick sweep). */
  readonly skirtWind?: Vec3;
  readonly subjectPos?: Vec3;
  readonly subjectRotY?: number;
  readonly fov?: number;
  readonly cameraPos?: Vec3;
  readonly cameraTarget?: Vec3;
  readonly portraitCameraPos?: Vec3;
  readonly portraitCameraTarget?: Vec3;
  readonly expression?: {
    readonly smile?: number;
    readonly fierce?: number;
    readonly smirk?: number;
  };
}

export interface SceneKeyframe {
  readonly id: PosePresetId;
  readonly fov: number;
  readonly cameraPos: Vec3;
  readonly cameraTarget: Vec3;
  readonly portraitCameraPos: Vec3;
  readonly portraitCameraTarget: Vec3;
  readonly subjectPos: Vec3;
  readonly subjectRotY: number;
  readonly subjectScale: number;
  readonly keyPos: Vec3;
  readonly rimPos: Vec3;
  readonly lineEndUv: readonly [number, number];
  readonly lineOpacity: number;
  readonly poseVariants: readonly PoseVariant[];
}

export function dampFactor(delta: number, lambda = 4.2): number {
  return 1 - Math.exp(-Math.max(delta, 0) * lambda);
}

export function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): [number, number, number] {
  return [lerpScalar(a[0], b[0], t), lerpScalar(a[1], b[1], t), lerpScalar(a[2], b[2], t)];
}
