import type { CharacterForm } from './types';

export interface ScenePlaceholderUrls {
  readonly hero?: string;
  readonly modules?: string;
  readonly download?: string;
}

export interface PlaceholderMap {
  readonly normal?: ScenePlaceholderUrls;
  readonly ember?: ScenePlaceholderUrls;
}

export interface RigSelection {
  readonly form: CharacterForm;
  readonly modelUrl: string | null;
  readonly placeholders: PlaceholderMap;
}

function readUrl(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function parseScenePlaceholderUrls(raw: unknown): ScenePlaceholderUrls | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const hero = readUrl(rec.hero) ?? undefined;
  const modules = readUrl(rec.modules) ?? undefined;
  const download = readUrl(rec.download) ?? undefined;
  if (!hero && !modules && !download) return undefined;
  return { hero, modules, download };
}

function parsePlaceholderMap(raw: unknown): PlaceholderMap {
  if (!raw || typeof raw !== 'object') return {};
  const rec = raw as Record<string, unknown>;
  return {
    normal: parseScenePlaceholderUrls(rec.normal),
    ember: parseScenePlaceholderUrls(rec.ember),
  };
}

export function parseRigSelection(
  info: unknown,
  preferLite: boolean,
  formOverride?: CharacterForm,
  rng: () => number = Math.random,
): RigSelection {
  const rec = info && typeof info === 'object' ? (info as Record<string, unknown>) : {};
  const normalUrl = readUrl(rec.modelUrl);
  const normalLiteUrl = readUrl(rec.liteModelUrl);
  const emberUrl = readUrl(rec.emberModelUrl);
  const emberLiteUrl = readUrl(rec.emberLiteModelUrl);
  const emberProb = typeof rec.emberProbability === 'number' ? rec.emberProbability : 0.25;

  const hasEmber = Boolean(emberUrl || emberLiteUrl);
  const form: CharacterForm =
    formOverride === 'ember' && hasEmber
      ? 'ember'
      : formOverride === 'normal'
        ? 'normal'
        : hasEmber && rng() < emberProb
          ? 'ember'
          : 'normal';

  const modelUrl =
    form === 'ember'
      ? preferLite && emberLiteUrl
        ? emberLiteUrl
        : (emberUrl ?? emberLiteUrl)
      : preferLite && normalLiteUrl
        ? normalLiteUrl
        : (normalUrl ?? normalLiteUrl);

  return {
    form,
    modelUrl,
    placeholders: parsePlaceholderMap(rec.placeholders),
  };
}

export async function resolveRigSelection(
  statusUrl = '/models/status.json',
  preferLite = false,
  formOverride?: CharacterForm,
): Promise<RigSelection> {
  try {
    const res = await fetch(statusUrl, { cache: 'no-store' });
    if (!res.ok) {
      return { form: formOverride ?? 'normal', modelUrl: null, placeholders: {} };
    }
    const info: unknown = await res.json();
    return parseRigSelection(info, preferLite, formOverride);
  } catch {
    return { form: formOverride ?? 'normal', modelUrl: null, placeholders: {} };
  }
}
