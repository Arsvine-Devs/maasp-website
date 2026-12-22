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
    cameraPos: [-0.22, 1.38, 2.18],
    cameraTarget: [-0.14, 1.27, 0.0],
    portraitCameraPos: [0.0, 1.42, 3.04],
    portraitCameraTarget: [0.0, 1.31, 0.0],
    subjectPos: [0.06, 0.0, 0.0],
    subjectRotY: -0.78,
    subjectScale: 1.0,
    keyPos: [-2.2, 2.5, 2.6],
    rimPos: [2.4, 2.2, -2.6],
    lineEndUv: [0.46, 0.43],
    lineOpacity: 0.44,
    poseVariants: [
      {
        // Reference 1:1 — Photo_20261217_063857.png: left arm drops diagonally to bandaged fist,
        // right arm crosses gracefully resting slender bare hand on top of left forearm/cuff.
        clip: null,
        subjectRotY: -0.78,
        bones: {
          spine: [0.03, -0.05, 0.02],
          chest: [0.02, -0.06, 0.02],
          leftShoulder: [0.0, 0.05, -0.05],
          rightShoulder: [0.0, -0.05, 0.03],
          head: [0.1, 0.5, 0.06],
        },
        leftArm: {
          wrist: [-0.08, 1.07, 0.17],
          elbowPole: [0.24, 1.2, 0.06],
          handAim: [-0.32, -0.9, 0.24],
          handUp: [-0.9, 0.25, -0.35],
          aimMode: 'hand',
          fingerCurl: 1.12,
        },
        rightArm: {
          wrist: [-0.08, 1.16, 0.22],
          elbowPole: [-0.25, 1.24, 0.08],
          handAim: [0.58, -0.74, -0.3],
          handUp: [0.68, 0.56, 0.46],
          aimMode: 'hand',
          fingerCurl: 0.5,
        },
        expression: { smile: 0.22 },
      },
      {
        clip: 'Thinking',
        clipTimeScale: 0.78,
        subjectRotY: -0.52,
        bones: {
          head: [0.04, 0.36, 0.04],
        },
        expression: { smile: 0.32 },
      },
      {
        clip: 'LookAround',
        clipTimeScale: 0.76,
        subjectRotY: -0.44,
        bones: {
          head: [0.02, 0.28, -0.03],
        },
        expression: { smile: 0.38 },
      },
    ],
  },
  {
    id: 'modules',
    fov: 26,
    cameraPos: [-0.42, 1.4, 2.08],
    cameraTarget: [0.4, 1.48, 0.0],
    portraitCameraPos: [0.0, 1.66, 2.52],
    portraitCameraTarget: [0.0, 1.5, 0.0],
    subjectPos: [-0.22, 0.0, 0.0],
    subjectRotY: 0.56,
    subjectScale: 1.0,
    keyPos: [2.4, 2.3, 2.5],
    rimPos: [-2.6, 2.0, -2.2],
    lineEndUv: [0.3, 0.46],
    lineOpacity: 0.28,
    poseVariants: [
      {
        clip: 'LookAround',
        clipTimeScale: 0.75,
        subjectRotY: 0.56,
        bones: {
          head: [-0.02, -0.18, -0.03],
        },
        expression: { smile: 0.26 },
      },
      {
        clip: 'Relax',
        clipTimeScale: 0.76,
        subjectRotY: 0.5,
        bones: {
          head: [-0.02, -0.12, 0.03],
        },
        expression: { smile: 0.32 },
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
    cameraPos: [-0.62, 1.46, 2.72],
    cameraTarget: [-0.28, 1.24, 0.0],
    portraitCameraPos: [-0.04, 1.46, 3.16],
    portraitCameraTarget: [0.0, 1.38, 0.0],
    subjectPos: [0.14, 0.0, -0.04],
    subjectRotY: 0.24,
    subjectScale: 1.0,
    keyPos: [-2.5, 2.2, 2.8],
    rimPos: [2.5, 2.4, -2.4],
    lineEndUv: [0.52, 0.36],
    lineOpacity: 0.36,
    poseVariants: [
      {
        clip: 'Relax',
        clipTimeScale: 0.8,
        subjectRotY: 0.24,
        bones: {
          head: [-0.02, -0.1, 0.03],
        },
        expression: { smile: 0.36 },
      },
      {
        clip: 'LookAround',
        clipTimeScale: 0.78,
        subjectRotY: 0.16,
        bones: {
          head: [-0.02, -0.08, -0.03],
        },
        expression: { smile: 0.4 },
      },
    ],
  },
];
