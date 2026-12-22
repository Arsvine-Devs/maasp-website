import { EMBER_POSE_PRESETS } from './posesEmber';
import { NORMAL_POSE_PRESETS } from './posesNormal';
import {
  type CharacterForm,
  type PosePresetId,
  type PoseVariant,
  type SceneKeyframe,
} from './types';

export { EMBER_POSE_PRESETS, NORMAL_POSE_PRESETS };
export const POSE_PRESETS = NORMAL_POSE_PRESETS;

export {
  type ArmIkTarget,
  type BoneKey,
  type BonePose,
  type CharacterForm,
  dampFactor,
  lerpScalar,
  lerpVec3,
  type PosePresetId,
  type PoseVariant,
  type SceneIndex,
  type SceneKeyframe,
  type Vec3,
} from './types';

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
  if (len === 0) return { bones: {} };
  const safeIdx = ((Math.trunc(variantIndex) % len) + len) % len;
  return list[safeIdx];
}
