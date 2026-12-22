import type { SceneDef } from '../lib/scenes';
import {
  type CharacterForm,
  dampFactor,
  getPosePreset,
  getPoseVariant,
  lerpScalar,
  type PoseVariant,
  type SceneKeyframe,
  type Vec3,
} from './posePresets';

function setVec3(target: [number, number, number], src: Vec3) {
  target[0] = src[0];
  target[1] = src[1];
  target[2] = src[2];
}

function dampVec3(cur: [number, number, number], target: Vec3, t: number) {
  cur[0] = lerpScalar(cur[0], target[0], t);
  cur[1] = lerpScalar(cur[1], target[1], t);
  cur[2] = lerpScalar(cur[2], target[2], t);
}

function pickDifferentVariant(cur: number, len: number): number {
  if (len <= 1) return 0;
  return (cur + 1 + Math.floor(Math.random() * (len - 1))) % len;
}

function randomDwellDuration(): number {
  return 7.5 + Math.random() * 4.5;
}

export interface StagePoseRig {
  readonly camPos: [number, number, number];
  readonly camTarget: [number, number, number];
  readonly portCamPos: [number, number, number];
  readonly portCamTarget: [number, number, number];
  readonly subjectPos: [number, number, number];
  readonly keyPos: [number, number, number];
  readonly rimPos: [number, number, number];
  fov: number;
  subjectRotY: number;
  subjectScale: number;
  lineEndX: number;
  lineEndY: number;
  lineOpacity: number;
  variantIndex: number;
  snap: (preset: SceneKeyframe, variant: PoseVariant) => void;
  updateVariantIndex: (
    sceneDef: SceneDef,
    preset: SceneKeyframe,
    dt: number,
    poseParam: number | null,
    menuOpen: boolean,
    reducedMotion: boolean,
    onVariantChange: (idx: number) => void,
  ) => PoseVariant;
  stepValues: (preset: SceneKeyframe, variant: PoseVariant, dt: number, snap: boolean) => void;
}

export function createStagePoseState(
  initialSceneIndex: number,
  initialForm: CharacterForm,
  poseParam: number | null,
): StagePoseRig {
  const initialPreset = getPosePreset(initialSceneIndex, initialForm);
  const startVariantIdx =
    poseParam !== null ? poseParam % Math.max(initialPreset.poseVariants.length, 1) : 0;
  const startVariant = getPoseVariant(initialPreset, startVariantIdx);

  let lastSceneIndex = initialSceneIndex;
  const visitedScenes = new Set<number>([initialSceneIndex]);
  let dwellRemaining = randomDwellDuration();

  const state: StagePoseRig = {
    camPos: [...initialPreset.cameraPos],
    camTarget: [...initialPreset.cameraTarget],
    portCamPos: [...initialPreset.portraitCameraPos],
    portCamTarget: [...initialPreset.portraitCameraTarget],
    subjectPos: [...initialPreset.subjectPos],
    keyPos: [...initialPreset.keyPos],
    rimPos: [...initialPreset.rimPos],
    fov: initialPreset.fov,
    subjectRotY: startVariant.subjectRotY ?? initialPreset.subjectRotY,
    subjectScale: initialPreset.subjectScale,
    lineEndX: initialPreset.lineEndUv[0],
    lineEndY: initialPreset.lineEndUv[1],
    lineOpacity: initialPreset.lineOpacity,
    variantIndex: startVariantIdx,
    snap(preset, variant) {
      setVec3(state.camPos, variant.cameraPos ?? preset.cameraPos);
      setVec3(state.camTarget, variant.cameraTarget ?? preset.cameraTarget);
      setVec3(state.portCamPos, variant.portraitCameraPos ?? preset.portraitCameraPos);
      setVec3(state.portCamTarget, variant.portraitCameraTarget ?? preset.portraitCameraTarget);
      state.fov = variant.fov ?? preset.fov;
      setVec3(state.subjectPos, variant.subjectPos ?? preset.subjectPos);
      state.subjectRotY = variant.subjectRotY ?? preset.subjectRotY;
      state.subjectScale = preset.subjectScale;
      setVec3(state.keyPos, preset.keyPos);
      setVec3(state.rimPos, preset.rimPos);
      state.lineEndX = preset.lineEndUv[0];
      state.lineEndY = preset.lineEndUv[1];
      state.lineOpacity = preset.lineOpacity;
    },
    updateVariantIndex(sceneDef, preset, dt, pinPose, menuOpen, reducedMotion, onVariantChange) {
      const len = Math.max(preset.poseVariants.length, 1);
      if (sceneDef.index !== lastSceneIndex) {
        lastSceneIndex = sceneDef.index;
        if (pinPose !== null) state.variantIndex = pinPose % len;
        else if (visitedScenes.has(sceneDef.index) && len > 1) {
          state.variantIndex = pickDifferentVariant(state.variantIndex, len);
        } else state.variantIndex = 0;
        visitedScenes.add(sceneDef.index);
        dwellRemaining = randomDwellDuration();
        onVariantChange(state.variantIndex);
      } else if (!reducedMotion && !menuOpen && !sceneDef.isOpaque && pinPose === null && len > 1) {
        dwellRemaining -= dt;
        if (dwellRemaining <= 0) {
          state.variantIndex = pickDifferentVariant(state.variantIndex, len);
          dwellRemaining = randomDwellDuration();
          onVariantChange(state.variantIndex);
        }
      }
      return getPoseVariant(preset, state.variantIndex);
    },
    stepValues(preset, variant, dt, shouldSnap) {
      if (shouldSnap) {
        state.snap(preset, variant);
        return;
      }
      const d = dampFactor(dt, 4.2);
      dampVec3(state.camPos, variant.cameraPos ?? preset.cameraPos, d);
      dampVec3(state.camTarget, variant.cameraTarget ?? preset.cameraTarget, d);
      dampVec3(state.portCamPos, variant.portraitCameraPos ?? preset.portraitCameraPos, d);
      dampVec3(state.portCamTarget, variant.portraitCameraTarget ?? preset.portraitCameraTarget, d);
      state.fov = lerpScalar(state.fov, variant.fov ?? preset.fov, d);
      dampVec3(state.subjectPos, variant.subjectPos ?? preset.subjectPos, d);
      state.subjectRotY = lerpScalar(
        state.subjectRotY,
        variant.subjectRotY ?? preset.subjectRotY,
        d,
      );
      state.subjectScale = lerpScalar(state.subjectScale, preset.subjectScale, d);
      dampVec3(state.keyPos, preset.keyPos, d);
      dampVec3(state.rimPos, preset.rimPos, d);
      state.lineEndX = lerpScalar(state.lineEndX, preset.lineEndUv[0], d);
      state.lineEndY = lerpScalar(state.lineEndY, preset.lineEndUv[1], d);
      state.lineOpacity = lerpScalar(state.lineOpacity, preset.lineOpacity, d);
    },
  };

  return state;
}
