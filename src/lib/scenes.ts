export type SceneId = 'hero' | 'modules' | 'interface' | 'download';
export type PlaceholderSceneKey = 'hero' | 'modules' | 'download';

export interface SceneDef {
  readonly index: number;
  readonly id: SceneId;
  readonly isOpaque: boolean;
  readonly placeholderKey: PlaceholderSceneKey | null;
  readonly placeholderFocusX: number | null;
}

export const SCENE_DEFS: readonly [SceneDef, SceneDef, SceneDef, SceneDef] = [
  { index: 0, id: 'hero', isOpaque: false, placeholderKey: 'hero', placeholderFocusX: 0.59 },
  { index: 1, id: 'modules', isOpaque: false, placeholderKey: 'modules', placeholderFocusX: 0.22 },
  { index: 2, id: 'interface', isOpaque: true, placeholderKey: null, placeholderFocusX: null },
  {
    index: 3,
    id: 'download',
    isOpaque: false,
    placeholderKey: 'download',
    placeholderFocusX: 0.67,
  },
] as const;

export const SCENE_IDS: readonly SceneId[] = SCENE_DEFS.map((s) => s.id);
export const SCENE_COUNT = SCENE_DEFS.length;

export function getSceneDef(index: number): SceneDef {
  const clamped = Math.min(Math.max(Math.round(index), 0), SCENE_DEFS.length - 1);
  return SCENE_DEFS[clamped];
}

export function getSceneIndexById(id: string): number {
  return SCENE_DEFS.findIndex((s) => s.id === id);
}
