import * as THREE from 'three';
import { getSceneDef } from '../lib/scenes';
import type { PlaceholderMap } from './characterRig';
import type { HalftonePipeline } from './halftonePost';
import type { CharacterForm } from './posePresets';

export interface PlaceholderManager {
  setPlaceholders: (map: PlaceholderMap) => void;
  ensureForScene: (sceneIndex: number, form: CharacterForm) => void;
  resetSceneTracking: () => void;
  dispose: () => void;
}

export function createPlaceholderManager(
  pipeline: HalftonePipeline,
  isCancelled: () => boolean,
  onReadyRedraw: () => void,
): PlaceholderManager {
  let placeholders: PlaceholderMap = {};
  const cache = new Map<string, THREE.Texture>();
  const loader = new THREE.TextureLoader();
  let requestId = 0;
  let lastScene = -1;

  return {
    setPlaceholders(map) {
      placeholders = map;
    },
    resetSceneTracking() {
      lastScene = -1;
    },
    ensureForScene(sceneIndex, form) {
      if (sceneIndex === lastScene) return;
      lastScene = sceneIndex;
      const def = getSceneDef(sceneIndex);
      if (!def.placeholderKey || def.placeholderFocusX === null) {
        requestId += 1;
        pipeline.setPlaceholderTexture(null);
        return;
      }

      const focusX = def.placeholderFocusX;
      const url = placeholders[form]?.[def.placeholderKey];
      if (!url) {
        requestId += 1;
        pipeline.setPlaceholderTexture(null);
        return;
      }

      const cached = cache.get(url);
      if (cached) {
        requestId += 1;
        pipeline.setPlaceholderTexture(cached, 1.6, focusX);
        return;
      }

      const reqId = ++requestId;
      loader.load(
        url,
        (tex) => {
          if (isCancelled()) {
            tex.dispose();
            return;
          }
          // Upload baked sRGB WebP as RGBA8 so the post shader reads sRGB without double-darkening.
          tex.colorSpace = THREE.NoColorSpace;
          tex.flipY = true;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          cache.set(url, tex);
          if (reqId === requestId) {
            pipeline.setPlaceholderTexture(tex, 1.6, focusX);
            onReadyRedraw();
          }
        },
        undefined,
        () => {
          if (reqId === requestId) pipeline.setPlaceholderTexture(null);
        },
      );
    },
    dispose() {
      pipeline.setPlaceholderTexture(null);
      for (const tex of cache.values()) tex.dispose();
      cache.clear();
    },
  };
}
