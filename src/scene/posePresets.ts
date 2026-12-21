import type { ArmIkTarget } from './armIk';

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

export interface PoseVariant {
  readonly bones: BonePose;
  readonly leftArm?: ArmIkTarget;
  readonly rightArm?: ArmIkTarget;
  readonly swordHand?: 'left' | 'right';
  readonly subjectRotY?: number;
  readonly fov?: number;
  readonly cameraPos?: Vec3;
  readonly cameraTarget?: Vec3;
  readonly portraitCameraPos?: Vec3;
  readonly portraitCameraTarget?: Vec3;
  /** Optional facial expression weights (used cleanly by Ember's 4 morphs & Normal's smile). */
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
  /** Multiple expressive pose variants cycled organically per scene. */
  readonly poseVariants: readonly PoseVariant[];
}

// Form 1 (normal) — Ashley normalized to height 1.78m with feet at y = 0.
export const POSE_PRESETS: readonly [SceneKeyframe, SceneKeyframe, SceneKeyframe, SceneKeyframe] = [
  {
    id: 'hero',
    fov: 26,
    cameraPos: [-0.26, 1.42, 2.38],
    cameraTarget: [-0.14, 1.3, 0.0],
    portraitCameraPos: [0.0, 1.44, 3.24],
    portraitCameraTarget: [0.0, 1.36, 0.0],
    subjectPos: [0.06, 0.0, 0.0],
    subjectRotY: -0.5,
    subjectScale: 1.0,
    keyPos: [-2.2, 2.5, 2.6],
    rimPos: [2.4, 2.2, -2.6],
    lineEndUv: [0.46, 0.43],
    lineOpacity: 0.44,
    poseVariants: [
      {
        bones: {
          spine: [0.02, -0.05, 0.02],
          chest: [0.02, -0.06, 0.02],
          leftShoulder: [0, 0.06, -0.04],
          rightShoulder: [0, -0.04, 0.04],
          head: [0.06, 0.34, 0.04],
        },
        rightArm: {
          wrist: [-0.16, 1.0, 0.09],
          elbowPole: [-0.28, 1.2, -0.06],
          handAim: [0.02, -0.96, 0.28],
          handUp: [0.95, 0, 0.3],
          aimMode: 'hand',
          fingerCurl: 0.56,
        },
        leftArm: {
          wrist: [-0.04, 1.09, 0.14],
          elbowPole: [0.22, 1.18, 0.02],
          handAim: [-0.9, -0.32, -0.28],
          handUp: [-0.22, -0.28, -0.93],
          aimMode: 'hand',
          fingerCurl: 0.48,
        },
        expression: { smile: 0.24 },
      },
      {
        bones: {
          spine: [0.01, -0.04, 0.02],
          chest: [0.02, -0.05, 0.02],
          leftShoulder: [0, 0.08, 0.08],
          head: [-0.02, 0.28, -0.06],
        },
        rightArm: {
          wrist: [-0.17, 0.99, 0.06],
          elbowPole: [-0.27, 1.19, -0.06],
          handAim: [0.05, -0.97, 0.22],
          handUp: [0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.34,
        },
        leftArm: {
          wrist: [0.13, 1.38, 0.22],
          elbowPole: [0.27, 1.18, 0.08],
          handAim: [-0.28, 0.9, 0.32],
          handUp: [-0.28, 0.22, -0.93],
          aimMode: 'hand',
          fingerCurl: 0.3,
        },
        expression: { smile: 0.42 },
      },
      {
        bones: {
          spine: [0.02, -0.06, 0.03],
          chest: [0.02, -0.06, 0.02],
          rightShoulder: [0, 0.08, -0.04],
          head: [-0.02, 0.26, 0.05],
        },
        rightArm: {
          wrist: [-0.06, 1.36, 0.19],
          elbowPole: [-0.26, 1.18, 0.06],
          handAim: [0.36, 0.86, -0.36],
          handUp: [0.32, -0.22, -0.92],
          aimMode: 'hand',
          fingerCurl: 0.35,
        },
        leftArm: {
          wrist: [0.16, 1.0, 0.06],
          elbowPole: [0.26, 1.19, -0.06],
          handAim: [-0.05, -0.97, 0.22],
          handUp: [-0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.32,
        },
        expression: { smile: 0.32 },
      },
    ],
  },
  {
    id: 'modules',
    fov: 26,
    cameraPos: [-0.42, 1.4, 2.04],
    cameraTarget: [0.4, 1.48, 0.0],
    portraitCameraPos: [0.0, 1.66, 2.52],
    portraitCameraTarget: [0.0, 1.5, 0.0],
    subjectPos: [-0.09, 0.0, 0.0],
    subjectRotY: 0.66,
    subjectScale: 1.0,
    keyPos: [2.4, 2.3, 2.5],
    rimPos: [-2.6, 2.0, -2.2],
    lineEndUv: [0.3, 0.46],
    lineOpacity: 0.28,
    poseVariants: [
      {
        bones: {
          spine: [-0.02, 0.1, -0.02],
          chest: [-0.02, 0.14, -0.02],
          head: [-0.03, -0.14, -0.03],
        },
        rightArm: {
          wrist: [-0.15, 0.99, 0.06],
          elbowPole: [-0.26, 1.19, -0.06],
          handAim: [0.04, -0.97, 0.2],
          handUp: [0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.32,
        },
        leftArm: {
          wrist: [0.06, 1.08, 0.15],
          elbowPole: [0.22, 1.18, 0.02],
          handAim: [-0.75, -0.45, 0.45],
          handUp: [-0.3, 0.3, -0.9],
          aimMode: 'hand',
          fingerCurl: 0.42,
        },
      },
      {
        bones: {
          spine: [-0.01, 0.08, -0.02],
          chest: [-0.01, 0.12, -0.02],
          head: [-0.02, -0.12, 0.03],
        },
        rightArm: {
          wrist: [-0.15, 0.99, 0.06],
          elbowPole: [-0.26, 1.19, -0.06],
          handAim: [0.04, -0.97, 0.2],
          handUp: [0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.32,
        },
        leftArm: {
          wrist: [0.05, 1.37, 0.19],
          elbowPole: [0.24, 1.17, 0.06],
          handAim: [-0.35, 0.85, -0.35],
          handUp: [-0.3, -0.2, -0.9],
          aimMode: 'hand',
          fingerCurl: 0.35,
        },
      },
    ],
  },
  {
    id: 'interface',
    fov: 28,
    cameraPos: [0.18, 1.66, 2.12],
    cameraTarget: [0.0, 1.48, 0.0],
    portraitCameraPos: [0.0, 1.56, 2.95],
    portraitCameraTarget: [0.0, 1.5, 0.0],
    subjectPos: [0.0, 0.0, 0.0],
    subjectRotY: -0.08,
    subjectScale: 1.0,
    keyPos: [-1.8, 2.8, 2.2],
    rimPos: [2.4, 2.0, -2.6],
    lineEndUv: [0.5, 0.44],
    lineOpacity: 0.22,
    poseVariants: [
      {
        bones: {
          head: [0.02, 0.04, 0.0],
        },
        rightArm: {
          wrist: [-0.17, 0.99, 0.04],
          elbowPole: [-0.27, 1.19, -0.06],
          handAim: [0.04, -0.97, 0.22],
          handUp: [0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.28,
        },
        leftArm: {
          wrist: [0.17, 0.99, 0.04],
          elbowPole: [0.27, 1.19, -0.06],
          handAim: [-0.04, -0.97, 0.22],
          handUp: [-0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.28,
        },
      },
    ],
  },
  {
    id: 'download',
    fov: 31,
    cameraPos: [-0.64, 1.48, 2.74],
    cameraTarget: [-0.3, 1.24, 0.0],
    portraitCameraPos: [-0.04, 1.46, 3.16],
    portraitCameraTarget: [0.0, 1.38, 0.0],
    subjectPos: [0.14, 0.0, -0.04],
    subjectRotY: 0.22,
    subjectScale: 1.0,
    keyPos: [-2.5, 2.2, 2.8],
    rimPos: [2.5, 2.4, -2.4],
    lineEndUv: [0.52, 0.36],
    lineOpacity: 0.36,
    poseVariants: [
      {
        bones: {
          hips: [0.0, 0.1, -0.05],
          spine: [0.03, -0.14, 0.07],
          chest: [0.02, -0.1, 0.04],
          leftShoulder: [0.0, -0.08, 0.08],
          rightShoulder: [0.0, 0.1, -0.04],
          head: [-0.04, -0.12, 0.05],
        },
        rightArm: {
          wrist: [-0.16, 1.02, 0.1],
          elbowPole: [-0.27, 1.2, -0.05],
          handAim: [0.06, -0.95, 0.3],
          handUp: [0.95, 0, 0.3],
          aimMode: 'hand',
          fingerCurl: 0.34,
        },
        leftArm: {
          wrist: [0.18, 1.06, 0.04],
          elbowPole: [0.35, 1.21, -0.06],
          handAim: [-0.55, -0.8, 0.22],
          handUp: [-0.85, 0.5, 0.12],
          aimMode: 'hand',
          fingerCurl: 0.45,
        },
      },
      {
        bones: {
          hips: [0.0, 0.08, -0.03],
          spine: [0.02, -0.08, 0.04],
          chest: [0.02, -0.08, 0.03],
          leftShoulder: [0, 0.08, 0.06],
          rightShoulder: [0, -0.04, 0.02],
          head: [-0.02, -0.08, 0.04],
        },
        rightArm: {
          wrist: [-0.16, 1.0, 0.06],
          elbowPole: [-0.26, 1.19, -0.06],
          handAim: [0.04, -0.97, 0.22],
          handUp: [0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.3,
        },
        leftArm: {
          wrist: [0.15, 1.4, 0.2],
          elbowPole: [0.27, 1.18, 0.08],
          handAim: [-0.25, 0.92, 0.28],
          handUp: [-0.25, 0.2, -0.94],
          aimMode: 'hand',
          fingerCurl: 0.3,
        },
        expression: { smile: 0.36 },
      },
    ],
  },
];

// Form 2 (ember — 厄什莉·炽焰觉醒) — normalized to height 1.86m with feet at y = 0.
export const EMBER_POSE_PRESETS: readonly [
  SceneKeyframe,
  SceneKeyframe,
  SceneKeyframe,
  SceneKeyframe,
] = [
  {
    id: 'hero',
    fov: 27,
    cameraPos: [-0.24, 1.46, 2.74],
    cameraTarget: [-0.14, 1.36, 0.0],
    portraitCameraPos: [0.0, 1.5, 3.68],
    portraitCameraTarget: [0.0, 1.42, 0.0],
    subjectPos: [0.1, 0.0, 0.0],
    subjectRotY: -1.12,
    subjectScale: 1.0,
    keyPos: [-2.2, 2.5, 2.6],
    rimPos: [2.4, 2.2, -2.6],
    lineEndUv: [0.46, 0.43],
    lineOpacity: 0.42,
    poseVariants: [
      {
        swordHand: 'right',
        subjectRotY: -1.12,
        bones: {
          spine: [-0.04, 0.14, -0.04],
          chest: [-0.03, 0.16, -0.03],
          rightShoulder: [0, 0.12, -0.14],
          leftShoulder: [0, -0.06, -0.04],
          head: [0.02, 0.9, -0.08],
        },
        rightArm: {
          wrist: [-0.04, 1.66, 0.43],
          elbowPole: [-0.14, 1.48, 0.22],
          handAim: [-0.34, -0.14, -0.93],
          handUp: [0.22, 0.52, 0.82],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.16, 0.99, -0.06],
          elbowPole: [0.22, 1.24, -0.14],
          handAim: [-0.08, -0.97, -0.22],
          handUp: [-0.95, 0.0, -0.3],
          aimMode: 'hand',
          fingerCurl: 0.45,
        },
        expression: { fierce: 0.94, smirk: 0.14, smile: 0.0 },
      },
      {
        swordHand: 'right',
        subjectRotY: -0.16,
        fov: 33,
        cameraPos: [-0.18, 1.08, 3.38],
        cameraTarget: [-0.06, 1.12, 0.0],
        portraitCameraPos: [0.0, 1.16, 4.15],
        portraitCameraTarget: [0.0, 1.14, 0.0],
        bones: {
          hips: [-0.14, -0.12, -0.08],
          spine: [0.16, 0.08, 0.04],
          chest: [0.14, 0.08, 0.03],
          leftShoulder: [0, -0.12, 0.08],
          rightShoulder: [0, 0.06, -0.06],
          head: [-0.1, 0.14, -0.06],
          rightThigh: [-1.72, -0.14, 0.24],
          rightKnee: [1.05, 0, 0],
          rightAnkle: [0.42, 0, 0],
          leftThigh: [0.18, 0.08, 0.1],
          leftKnee: [0.14, 0, 0],
        },
        rightArm: {
          wrist: [-0.26, 1.1, 0.14],
          elbowPole: [-0.28, 1.26, -0.1],
          handAim: [-0.78, 0.6, 0.14],
          handUp: [0.6, 0.78, -0.14],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.42, 1.2, -0.1],
          elbowPole: [0.3, 1.32, -0.18],
          handAim: [0.74, -0.62, -0.26],
          handUp: [-0.55, -0.78, 0.28],
          aimMode: 'hand',
          fingerCurl: 1.26,
        },
        expression: { fierce: 1.0, smirk: 0.1, smile: 0 },
      },
      {
        swordHand: 'right',
        subjectRotY: -0.26,
        bones: {
          spine: [-0.03, -0.06, 0.02],
          chest: [-0.02, -0.06, 0.02],
          leftShoulder: [0, 0.06, 0.06],
          head: [-0.05, 0.22, -0.06],
        },
        rightArm: {
          wrist: [-0.22, 1.03, 0.08],
          elbowPole: [-0.26, 1.25, -0.1],
          handAim: [-0.46, 0.85, -0.25],
          handUp: [0.82, 0.5, 0.26],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.11, 1.36, 0.22],
          elbowPole: [0.22, 1.18, 0.06],
          handAim: [-0.28, 0.88, 0.36],
          handUp: [-0.36, 0.16, -0.92],
          aimMode: 'hand',
          fingerCurl: 0.42,
        },
        expression: { smirk: 0.94, fierce: 0.18, smile: 0 },
      },
    ],
  },
  {
    id: 'modules',
    fov: 27,
    cameraPos: [-0.46, 1.46, 2.42],
    cameraTarget: [0.42, 1.5, 0.0],
    portraitCameraPos: [0.0, 1.66, 2.9],
    portraitCameraTarget: [0.0, 1.5, 0.0],
    subjectPos: [-0.14, 0.0, 0.0],
    subjectRotY: 0.56,
    subjectScale: 1.0,
    keyPos: [2.4, 2.3, 2.5],
    rimPos: [-2.6, 2.0, -2.2],
    lineEndUv: [0.3, 0.46],
    lineOpacity: 0.28,
    poseVariants: [
      {
        swordHand: 'right',
        bones: {
          spine: [-0.02, 0.08, -0.03],
          chest: [-0.02, 0.12, -0.02],
          head: [-0.03, -0.16, -0.03],
        },
        rightArm: {
          wrist: [-0.2, 1.01, -0.02],
          elbowPole: [-0.24, 1.24, -0.12],
          handAim: [-0.28, 0.88, -0.38],
          handUp: [0.84, 0.32, 0.42],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.14, 1.02, 0.08],
          elbowPole: [0.22, 1.22, -0.04],
          handAim: [-0.15, -0.96, 0.22],
          handUp: [-0.94, 0.1, -0.32],
          aimMode: 'hand',
          fingerCurl: 0.4,
        },
        expression: { smirk: 0.85, fierce: 0.35, smile: 0 },
      },
      {
        swordHand: 'right',
        bones: {
          spine: [-0.02, 0.08, -0.02],
          chest: [-0.02, 0.1, -0.02],
          head: [-0.03, -0.14, 0.03],
        },
        rightArm: {
          wrist: [-0.2, 1.01, -0.04],
          elbowPole: [-0.24, 1.24, -0.12],
          handAim: [-0.28, 0.88, -0.38],
          handUp: [0.84, 0.32, 0.42],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.06, 1.37, 0.19],
          elbowPole: [0.24, 1.17, 0.06],
          handAim: [-0.35, 0.85, -0.35],
          handUp: [-0.3, -0.2, -0.9],
          aimMode: 'hand',
          fingerCurl: 0.36,
        },
        expression: { fierce: 0.85, smirk: 0.25, smile: 0 },
      },
    ],
  },
  {
    id: 'interface',
    fov: 28,
    cameraPos: [0.18, 1.66, 2.12],
    cameraTarget: [0.0, 1.48, 0.0],
    portraitCameraPos: [0.0, 1.56, 2.95],
    portraitCameraTarget: [0.0, 1.5, 0.0],
    subjectPos: [0.0, 0.0, 0.0],
    subjectRotY: -0.08,
    subjectScale: 1.0,
    keyPos: [-1.8, 2.8, 2.2],
    rimPos: [2.4, 2.0, -2.6],
    lineEndUv: [0.5, 0.44],
    lineOpacity: 0.22,
    poseVariants: [
      {
        swordHand: 'right',
        bones: {
          head: [0.02, 0.04, 0.0],
        },
        rightArm: {
          wrist: [-0.2, 1.0, -0.06],
          elbowPole: [-0.28, 1.2, -0.14],
          handAim: [-0.08, -0.88, -0.46],
          handUp: [0.95, -0.08, -0.28],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.17, 1.0, 0.04],
          elbowPole: [0.27, 1.19, -0.06],
          handAim: [-0.04, -0.97, 0.22],
          handUp: [-0.96, 0, 0.28],
          aimMode: 'hand',
          fingerCurl: 0.3,
        },
      },
    ],
  },
  {
    id: 'download',
    fov: 31,
    cameraPos: [-0.66, 1.5, 2.94],
    cameraTarget: [-0.3, 1.28, 0.0],
    portraitCameraPos: [-0.04, 1.48, 3.45],
    portraitCameraTarget: [0.0, 1.4, 0.0],
    subjectPos: [0.16, 0.0, -0.04],
    subjectRotY: 0.2,
    subjectScale: 1.0,
    keyPos: [-2.5, 2.2, 2.8],
    rimPos: [2.5, 2.4, -2.4],
    lineEndUv: [0.52, 0.36],
    lineOpacity: 0.36,
    poseVariants: [
      {
        swordHand: 'right',
        bones: {
          hips: [0, 0.08, -0.04],
          spine: [-0.02, 0.08, -0.03],
          chest: [-0.02, 0.08, -0.02],
          head: [-0.04, -0.14, 0.04],
        },
        rightArm: {
          wrist: [-0.21, 1.01, 0.06],
          elbowPole: [-0.25, 1.24, -0.1],
          handAim: [0.26, 0.91, -0.32],
          handUp: [-0.84, 0.34, 0.42],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.18, 1.06, 0.04],
          elbowPole: [0.32, 1.22, -0.06],
          handAim: [-0.55, -0.8, 0.22],
          handUp: [-0.85, 0.5, 0.12],
          aimMode: 'hand',
          fingerCurl: 0.45,
        },
        expression: { fierce: 0.72, smile: 0.3, smirk: 0.15 },
      },
      {
        swordHand: 'right',
        subjectRotY: -0.95,
        bones: {
          spine: [-0.04, 0.14, -0.04],
          chest: [-0.03, 0.16, -0.03],
          rightShoulder: [0, 0.12, -0.14],
          leftShoulder: [0, -0.06, -0.04],
          head: [0.02, 0.9, -0.08],
        },
        rightArm: {
          wrist: [-0.04, 1.66, 0.43],
          elbowPole: [-0.14, 1.48, 0.22],
          handAim: [-0.34, -0.14, -0.93],
          handUp: [0.22, 0.52, 0.82],
          aimMode: 'sword',
          fingerCurl: 1.24,
        },
        leftArm: {
          wrist: [0.16, 0.99, -0.06],
          elbowPole: [0.22, 1.24, -0.14],
          handAim: [-0.08, -0.97, -0.22],
          handUp: [-0.95, 0.0, -0.3],
          aimMode: 'hand',
          fingerCurl: 0.45,
        },
        expression: { fierce: 0.94, smirk: 0.14, smile: 0.0 },
      },
    ],
  },
];

export const POSE_PRESETS_BY_ID: Readonly<Record<PosePresetId, SceneKeyframe>> = {
  hero: POSE_PRESETS[0],
  modules: POSE_PRESETS[1],
  interface: POSE_PRESETS[2],
  download: POSE_PRESETS[3],
};

export function getPosePreset(sceneIndex: number, form: CharacterForm = 'normal'): SceneKeyframe {
  const bank = form === 'ember' ? EMBER_POSE_PRESETS : POSE_PRESETS;
  const clamped = Math.min(Math.max(Math.round(sceneIndex), 0), bank.length - 1);
  return bank[clamped];
}

export function getPoseVariant(preset: SceneKeyframe, variantIndex: number): PoseVariant {
  const list = preset.poseVariants;
  const len = list.length;
  if (len === 0) {
    return { bones: {} };
  }
  const safeIdx = ((Math.trunc(variantIndex) % len) + len) % len;
  return list[safeIdx];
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
