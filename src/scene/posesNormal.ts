import type { SceneKeyframe } from './types';

// Form 1 (normal) — hips-centered at (0, 1.149, 0), height 1.78m, feet at y = 0.
export const NORMAL_POSE_PRESETS: readonly [
  SceneKeyframe,
  SceneKeyframe,
  SceneKeyframe,
  SceneKeyframe,
] = [
  {
    id: 'hero',
    fov: 26,
    cameraPos: [-0.22, 1.38, 2.24],
    cameraTarget: [-0.14, 1.28, 0.0],
    portraitCameraPos: [0.0, 1.42, 3.04],
    portraitCameraTarget: [0.0, 1.31, 0.0],
    subjectPos: [0.06, 0.0, 0.0],
    subjectRotY: -0.66,
    subjectScale: 1.0,
    keyPos: [-2.2, 2.5, 2.6],
    rimPos: [2.4, 2.2, -2.6],
    lineEndUv: [0.46, 0.43],
    lineOpacity: 0.44,
    poseVariants: [
      {
        // Reference 1:1 — Photo_20261217_063857.png: near LEFT sleeve drops diagonally across
        // waist to a soft relaxed fist; far RIGHT hand (gold cuff) rests palm-down gently on top of left cuff.
        clip: null,
        subjectRotY: -0.66,
        bones: {
          spine: [0.02, -0.04, 0.02],
          chest: [0.02, -0.05, 0.02],
          leftShoulder: [0.0, 0.04, -0.05],
          rightShoulder: [0.0, -0.04, 0.04],
          head: [0.09, 0.4, 0.05],
        },
        leftArm: {
          wrist: [-0.08, 1.03, 0.17],
          elbowPole: [0.21, 1.21, 0.02],
          handAim: [-0.28, -0.92, 0.26],
          handUp: [-0.88, 0.22, -0.42],
          aimMode: 'hand',
          fingerCurl: 0.96,
        },
        rightArm: {
          wrist: [-0.06, 1.14, 0.205],
          elbowPole: [-0.2, 1.21, 0.08],
          handAim: [0.58, -0.76, -0.28],
          handUp: [-0.25, -0.55, -0.79],
          aimMode: 'hand',
          fingerCurl: 0.26,
        },
        expression: { smile: 0.14 },
      },
      {
        // Calm poised standing idle with natural breathing and relaxed lowered arms.
        clip: 'IdleLoop',
        clipTimeScale: 0.88,
        subjectRotY: -0.34,
        bones: {
          head: [0.04, 0.26, 0.03],
        },
        expression: { smile: 0.28 },
      },
      {
        // Gentle attentive look-around with arms resting naturally at sides.
        clip: 'LookAround',
        clipTimeScale: 0.72,
        subjectRotY: -0.48,
        bones: {
          head: [0.03, 0.3, -0.02],
        },
        expression: { smile: 0.22 },
      },
    ],
  },
  {
    id: 'modules',
    fov: 26,
    cameraPos: [-0.42, 1.4, 2.12],
    cameraTarget: [0.4, 1.48, 0.0],
    portraitCameraPos: [0.0, 1.66, 2.52],
    portraitCameraTarget: [0.0, 1.5, 0.0],
    subjectPos: [-0.2, 0.0, 0.0],
    subjectRotY: 0.56,
    subjectScale: 1.0,
    keyPos: [2.4, 2.3, 2.5],
    rimPos: [-2.6, 2.0, -2.2],
    lineEndUv: [0.3, 0.46],
    lineOpacity: 0.28,
    poseVariants: [
      {
        clip: 'IdleLoop',
        clipTimeScale: 0.86,
        subjectRotY: 0.56,
        bones: {
          head: [-0.02, -0.18, -0.02],
        },
        expression: { smile: 0.24 },
      },
      {
        clip: 'LookAround',
        clipTimeScale: 0.72,
        subjectRotY: 0.46,
        bones: {
          head: [-0.02, -0.14, 0.02],
        },
        expression: { smile: 0.28 },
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
        clip: 'IdleLoop',
        clipTimeScale: 0.85,
        bones: {
          head: [0.02, 0.04, 0.0],
        },
      },
    ],
  },
  {
    id: 'download',
    fov: 30,
    cameraPos: [-0.62, 1.46, 2.74],
    cameraTarget: [-0.28, 1.25, 0.0],
    portraitCameraPos: [-0.04, 1.46, 3.16],
    portraitCameraTarget: [0.0, 1.38, 0.0],
    subjectPos: [0.14, 0.0, -0.04],
    subjectRotY: 0.2,
    subjectScale: 1.0,
    keyPos: [-2.5, 2.2, 2.8],
    rimPos: [2.5, 2.4, -2.4],
    lineEndUv: [0.52, 0.36],
    lineOpacity: 0.36,
    poseVariants: [
      {
        clip: 'IdleLoop',
        clipTimeScale: 0.88,
        subjectRotY: 0.2,
        bones: {
          head: [-0.02, -0.1, 0.02],
        },
        expression: { smile: 0.3 },
      },
      {
        clip: 'LookAround',
        clipTimeScale: 0.74,
        subjectRotY: -0.2,
        bones: {
          head: [-0.01, 0.14, -0.02],
        },
        expression: { smile: 0.34 },
      },
    ],
  },
];
