export type ClientOs = 'windows' | 'other';

export function detectPlatform(userAgent: string, uaDataPlatform = ''): ClientOs {
  const ua = userAgent || '';
  const platform = uaDataPlatform || '';
  const isMobile = /android|iphone|ipad|ipod|mobile|windows phone|iemobile|wpdesktop/i.test(ua);
  if (isMobile) return 'other';
  if (platform) return /^win/i.test(platform) ? 'windows' : 'other';
  if (/windows nt|win64|win32|wow64/i.test(ua)) return 'windows';
  return 'other';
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
