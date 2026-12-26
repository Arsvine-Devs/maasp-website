import {
  fetchReleaseManifest,
  parseReleaseManifest as parseSdkReleaseManifest,
  releaseGateUrl,
} from '@arsvine/sdk/releases';
import { site } from '../../config/site.mjs';
import type { ReleaseMetadata } from '../../config/site.d.mts';

export type { ReleaseMetadata };

export interface ResolveDownloadHrefOptions {
  readonly useGate?: boolean;
}

const ALLOWED_RELEASE_URL_PREFIXES = [
  `${site.releaseBaseUrl}/`,
  `${site.githubRepoUrl}/releases/download/`,
] as const;

export function parseReleaseManifest(raw: unknown): ReleaseMetadata | null {
  const parsed = parseSdkReleaseManifest(raw, ALLOWED_RELEASE_URL_PREFIXES);
  if (!parsed || !parsed.filename.endsWith('.zip')) {
    return null;
  }
  return parsed;
}

/**
 * Resolves the active download href for a verified release.
 * Defaults to the direct release URL until Phase C deploys `/_a/dl/*` on Alice VPS.
 */
export function resolveDownloadHref(
  release: Pick<ReleaseMetadata, 'filename' | 'downloadUrl'>,
  options: ResolveDownloadHrefOptions = {},
): string {
  if (options.useGate) {
    return releaseGateUrl(site.id, release.filename);
  }
  return release.downloadUrl;
}

export async function fetchLatestRelease(signal?: AbortSignal): Promise<ReleaseMetadata> {
  try {
    const manifest = await fetchReleaseManifest(site.id, {
      manifestUrl: site.releaseManifestUrl,
      allowedUrlPrefixes: ALLOWED_RELEASE_URL_PREFIXES,
      fetch: (input, init) => globalThis.fetch(input, { ...init, cache: 'no-store' }),
      signal,
    });
    if (!manifest || !manifest.filename.endsWith('.zip')) {
      return site.fallbackRelease;
    }
    return manifest;
  } catch {
    return site.fallbackRelease;
  }
}
