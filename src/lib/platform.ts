import { type ClientOs, detectClientOs } from '@arsvine/web-kit/platform';

export type { ClientOs };

export function detectPlatform(userAgent: string, uaDataPlatform = ''): ClientOs {
  return detectClientOs(userAgent, uaDataPlatform);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function shortSha(sha: string): string {
  if (!sha || sha.length < 16) return sha;
  return `${sha.slice(0, 12)}…${sha.slice(-8)}`;
}
