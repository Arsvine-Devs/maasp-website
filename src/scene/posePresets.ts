export type PosePresetId = 'hero' | 'footer';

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
  | 'rightShoulder'
  | 'leftUpperArm'
  | 'rightUpperArm'
  | 'leftLowerArm'
  | 'rightLowerArm'
  | 'leftHand'
  | 'rightHand';

export interface SceneKeyframe {
  readonly id: PosePresetId;
  readonly cameraPos: Vec3;
  readonly cameraTarget: Vec3;
  readonly cameraFov: number;
  readonly subjectPos: Vec3;
  readonly subjectRotY: number;
  readonly subjectScale: number;
  readonly lineEndUv: readonly [number, number];
  readonly lineOpacity: number;
  readonly bones: Partial<Record<BoneKey, Vec3>>;
}

// Ashley is normalized to height 1.78m with feet at y = 0.
// Head/eyes sit at y ≈ 1.56..1.62, beret top at y ≈ 1.78, collarbone/bow at y ≈ 1.40.
// Measured upper-arm rest vector is ~52.7° from straight down (-Y).
// Right-handed glTF arm signs: leftUpperArm negative rz lowers arm; rightUpperArm positive rz lowers arm.
export const POSE_PRESETS: Record<PosePresetId, SceneKeyframe> = {
  hero: {
    id: 'hero',
    cameraPos: [-0.26, 1.54, 1.58],
    cameraTarget: [-0.11, 1.48, 0.0],
    cameraFov: 26,
    subjectPos: [0.06, 0.0, 0.0],
    subjectRotY: 0.0,
    subjectScale: 1.0,
    lineEndUv: [0.46, 0.43],
    lineOpacity: 0.48,
    bones: {
      hips: [0.0, -0.2, 0.0],
      spine: [0.02, 0.05, -0.015],
      spine1: [0.01, 0.04, 0.0],
      chest: [0.02, 0.07, -0.01],
      neck: [-0.015, 0.06, 0.015],
      head: [-0.025, 0.16, 0.032],
      leftShoulder: [0.0, 0.0, -0.08],
      rightShoulder: [0.0, 0.0, 0.08],
      leftUpperArm: [0.08, 0.12, -0.68],
      rightUpperArm: [0.06, -0.1, 0.68],
      leftLowerArm: [0.22, 0.18, -0.14],
      rightLowerArm: [0.18, -0.16, 0.12],
      leftHand: [0.0, 0.0, -0.12],
      rightHand: [0.0, 0.0, 0.12],
    },
  },
  footer: {
    id: 'footer',
    cameraPos: [-0.42, 1.62, 2.36],
    cameraTarget: [-0.22, 1.56, 0.0],
    cameraFov: 28,
    subjectPos: [0.08, 0.0, -0.1],
    subjectRotY: 0.04,
    subjectScale: 1.0,
    lineEndUv: [0.54, 0.36],
    lineOpacity: 0.34,
    bones: {
      hips: [0.0, 0.16, 0.0],
      spine: [0.01, -0.04, 0.01],
      spine1: [0.0, -0.03, 0.0],
      chest: [-0.01, -0.05, 0.01],
      neck: [-0.015, -0.06, -0.015],
      head: [-0.02, -0.12, -0.02],
      leftShoulder: [0.0, 0.0, -0.09],
      rightShoulder: [0.0, 0.0, 0.09],
      leftUpperArm: [0.06, 0.08, -0.72],
      rightUpperArm: [0.08, -0.08, 0.7],
      leftLowerArm: [0.18, 0.14, -0.1],
      rightLowerArm: [0.2, -0.16, 0.12],
      leftHand: [0.0, 0.0, -0.1],
      rightHand: [0.0, 0.0, 0.1],
    },
  },
};

export function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): [number, number, number] {
  return [lerpScalar(a[0], b[0], t), lerpScalar(a[1], b[1], t), lerpScalar(a[2], b[2], t)];
}
