import { site } from '../../config/site.mjs';
import type { ReleaseMetadata } from '../../config/site.d.mts';

export type { ReleaseMetadata };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isAllowedReleaseUrl(url: string): boolean {
  return (
    url.startsWith(`${site.releaseBaseUrl}/`) ||
    url.startsWith(`${site.githubRepoUrl}/releases/download/`)
  );
}

export function parseReleaseManifest(raw: unknown): ReleaseMetadata | null {
  if (!isRecord(raw)) return null;
  const { version, filename, sizeBytes, sha256, downloadUrl, checksumsUrl, publishedAt, channel } =
    raw;
  if (
    typeof version !== 'string' ||
    !version.trim() ||
    typeof filename !== 'string' ||
    !filename.endsWith('.zip') ||
    typeof sizeBytes !== 'number' ||
    !Number.isFinite(sizeBytes) ||
    sizeBytes <= 0 ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(sha256) ||
    typeof downloadUrl !== 'string' ||
    !isAllowedReleaseUrl(downloadUrl) ||
    typeof checksumsUrl !== 'string' ||
    !isAllowedReleaseUrl(checksumsUrl)
  ) {
    return null;
  }
  return {
    version,
    filename,
    sizeBytes,
    sha256: sha256.toLowerCase(),
    downloadUrl,
    checksumsUrl,
    publishedAt: typeof publishedAt === 'string' ? publishedAt : '',
    channel: typeof channel === 'string' ? channel : 'experimental',
  };
}

export async function fetchLatestRelease(signal?: AbortSignal): Promise<ReleaseMetadata> {
  try {
    const response = await fetch(site.releaseManifestUrl, {
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return site.fallbackRelease;
    const data: unknown = await response.json();
    return parseReleaseManifest(data) ?? site.fallbackRelease;
  } catch {
    return site.fallbackRelease;
  }
}
