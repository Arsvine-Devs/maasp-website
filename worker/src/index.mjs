/**
 * Zero-bill Cloudflare R2 release gateway with automatic GitHub Release mirroring
 * and gradual per-visitor canary cutover to GitHub Releases.
 *
 * - Cron (every 10 min) + stale-read background refresh follow GitHub's
 *   /releases/latest 302 redirect (zero API token, zero 60/hr API rate limit),
 *   verify SHA-256 while streaming into R2, persist state in D1, and prune old zips.
 * - Traffic shifts smoothly to GitHub Releases as monthly usage approaches 8 GiB /
 *   500,000 requests (sticky per visitor IP per UTC month):
 *     < 50%:   0% GitHub (100% R2)
 *     50–65%: 25% GitHub
 *     65–80%: 50% GitHub
 *     80–90%: 75% GitHub
 *     90–98%: 90% GitHub
 *     >= 98%: 100% GitHub (fail-closed hard stop, zero R2 reads)
 */

const MONTHLY_BYTE_LIMIT = 8 * 1024 * 1024 * 1024; // 8 GiB
const MONTHLY_REQUEST_LIMIT = 500_000;
const MAX_BUCKET_BYTES = 8 * 1024 * 1024 * 1024; // 8 GiB storage guard (< 10 GB free tier)
const STALE_CHECK_MS = 5 * 60 * 1000; // 5 min background freshness threshold
const SYNC_LEASE_MS = 120 * 1000; // 2 min atomic sync lease
const ALLOWED_ORIGIN = 'https://maasp.arsvine.com';
const PUBLIC_ORIGIN = 'https://dl.arsvine.com';
const GITHUB_REPO = 'https://github.com/ArsvineZhu/MaaSilverPalace';
const GITHUB_UA = 'arsvine-release-gateway/1.0';
const PREFIX = 'maasp';
const RELEASE_ID = 'maasp';

const ZIP_RE =
  /^\/maasp\/(MaaSilverPalace-win-x86_64-([A-Za-z0-9._-]+?)(?:-(?:online|full))?\.zip)$/;
const FILENAME_RE = /^MaaSilverPalace-win-x86_64-[A-Za-z0-9._-]+\.zip$/;
const TAG_RE = /^[A-Za-z0-9._-]+$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;
const DATE_TAG_RE = /^(?:dev-)?(\d{4})(\d{2})(\d{2})(?:[.\-_T]\d{4,6})?(?:-[0-9a-f]{7,12})?$/i;
const SEMVER_DEV_DATE_RE = /^\d+\.\d+\.\d+-dev\.(\d{2})(\d{2})(\d{2})\.\d+$/i;

export const CANARY_TIERS = Object.freeze([
  Object.freeze({ minRatio: 0.98, githubPercent: 100 }),
  Object.freeze({ minRatio: 0.9, githubPercent: 90 }),
  Object.freeze({ minRatio: 0.8, githubPercent: 75 }),
  Object.freeze({ minRatio: 0.65, githubPercent: 50 }),
  Object.freeze({ minRatio: 0.5, githubPercent: 25 }),
]);

export function computeGithubSharePercent(usage) {
  if (!usage) return 100;
  if (usage.tripped === 1) return 100;
  const bytesServed = Number(usage.bytes_served) || 0;
  const requests = Number(usage.requests) || 0;
  const ratio = Math.max(bytesServed / MONTHLY_BYTE_LIMIT, requests / MONTHLY_REQUEST_LIMIT);
  for (const tier of CANARY_TIERS) {
    if (ratio >= tier.minRatio) {
      return tier.githubPercent;
    }
  }
  return 0;
}

export function selectTrafficRoute(usage, bucket) {
  const githubSharePercent = computeGithubSharePercent(usage);
  if (githubSharePercent >= 100) {
    return {
      route: 'github',
      githubSharePercent: 100,
      mode: 'github-only',
      reason: 'monthly_quota_exceeded',
    };
  }
  if (githubSharePercent <= 0) {
    return {
      route: 'r2',
      githubSharePercent: 0,
      mode: 'r2',
      reason: 'within_quota',
    };
  }
  const normalizedBucket = Number.isInteger(bucket) ? ((bucket % 100) + 100) % 100 : 0;
  const route = normalizedBucket < githubSharePercent ? 'github' : 'r2';
  return {
    route,
    githubSharePercent,
    mode: 'canary',
    reason: route === 'github' ? 'canary_throttle' : 'within_quota',
  };
}

export async function computeVisitorBucket(month, clientIp) {
  const input = `${month}:${clientIp || 'unknown'}`;
  const digest = await sha256Bytes(input);
  return ((digest[0] << 8) | digest[1]) % 100;
}

export function extractReleaseTagFromLocation(location) {
  if (typeof location !== 'string' || !location) return null;
  let pathname;
  try {
    pathname = new URL(location, 'https://github.com').pathname;
  } catch {
    return null;
  }
  const marker = '/releases/tag/';
  const idx = pathname.indexOf(marker);
  if (idx === -1) return null;
  const rawTag = pathname.slice(idx + marker.length).split('/')[0];
  let tag;
  try {
    tag = decodeURIComponent(rawTag);
  } catch {
    return null;
  }
  return TAG_RE.test(tag) ? tag : null;
}

export function parseChecksumsText(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const entries = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^([a-f0-9]{64})\s+\*?(\S+)$/i.exec(line);
    if (!match) continue;
    const sha256 = match[1].toLowerCase();
    const filename = match[2];
    if (!FILENAME_RE.test(filename)) continue;
    entries.push({ filename, sha256 });
  }
  if (entries.length === 0) return null;
  return entries.find((item) => item.filename.endsWith('-online.zip')) ?? entries[0];
}

export function buildManifest(releaseRow, route, githubSharePercent) {
  const useGithub = route === 'github';
  const tagEnc = encodeURIComponent(releaseRow.tag);
  const fileEnc = encodeURIComponent(releaseRow.filename);
  const downloadUrl = useGithub
    ? `${GITHUB_REPO}/releases/download/${tagEnc}/${fileEnc}`
    : `${PUBLIC_ORIGIN}/${PREFIX}/${releaseRow.filename}`;
  const checksumsUrl = useGithub
    ? `${GITHUB_REPO}/releases/download/${tagEnc}/SHA256SUMS.txt`
    : `${PUBLIC_ORIGIN}/${PREFIX}/SHA256SUMS.txt`;
  return {
    version: releaseRow.version,
    filename: releaseRow.filename,
    sizeBytes: Number(releaseRow.size_bytes),
    sha256: releaseRow.sha256,
    downloadUrl,
    checksumsUrl,
    publishedAt: releaseRow.published_at,
    channel: releaseRow.channel,
    route: useGithub ? 'github' : 'r2',
    canaryPercent: githubSharePercent,
  };
}

function utcMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

export function formatPublishedDate(tag, lastModifiedHeader) {
  const semverDevMatch = SEMVER_DEV_DATE_RE.exec(tag);
  if (semverDevMatch) {
    return `20${semverDevMatch[1]}-${semverDevMatch[2]}-${semverDevMatch[3]}`;
  }
  const dateMatch = DATE_TAG_RE.exec(tag);
  if (dateMatch) {
    return `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
  }
  if (lastModifiedHeader) {
    const parsed = new Date(lastModifiedHeader);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Expose-Headers':
      'Accept-Ranges, Content-Range, Content-Length, ETag, X-Quota-Remaining-Bytes, X-Traffic-Route, X-Canary-Percent',
    Vary: 'Origin',
  };
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload, null, 2) + '\n', {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(),
      ...extraHeaders,
    },
  });
}

async function sha256Bytes(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyBearerToken(authHeader, expectedToken) {
  if (!expectedToken || !authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided) return false;
  const [a, b] = await Promise.all([sha256Bytes(provided), sha256Bytes(expectedToken)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function readUsage(db, month) {
  const row = await db
    .prepare(
      'SELECT month, bytes_served, requests, tripped, updated_at FROM monthly_usage WHERE month = ?1',
    )
    .bind(month)
    .first();
  if (!row) {
    return { month, bytes_served: 0, requests: 0, tripped: 0, updated_at: null };
  }
  return {
    month: row.month,
    bytes_served: Number(row.bytes_served) || 0,
    requests: Number(row.requests) || 0,
    tripped: Number(row.tripped) || 0,
    updated_at: row.updated_at,
  };
}

async function recordUsage(db, month, bytesDelta) {
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `INSERT INTO monthly_usage (month, bytes_served, requests, tripped, updated_at)
       VALUES (?1, ?2, 1, CASE WHEN ?2 >= ?3 OR 1 >= ?4 THEN 1 ELSE 0 END, ?5)
       ON CONFLICT(month) DO UPDATE SET
         bytes_served = bytes_served + ?2,
         requests = requests + 1,
         tripped = CASE WHEN bytes_served + ?2 >= ?3 OR requests + 1 >= ?4 THEN 1 ELSE tripped END,
         updated_at = ?5
       RETURNING bytes_served, requests, tripped`,
    )
    .bind(month, bytesDelta, MONTHLY_BYTE_LIMIT, MONTHLY_REQUEST_LIMIT, now)
    .first();
  return {
    bytes_served: Number(row?.bytes_served) || 0,
    requests: Number(row?.requests) || 0,
    tripped: Number(row?.tripped) || 0,
  };
}

async function readReleaseState(db) {
  const row = await db
    .prepare(
      `SELECT id, tag, version, filename, size_bytes, sha256, published_at, channel,
              checksums_text, synced_at, last_checked_at, sync_in_progress_until
       FROM release_state WHERE id = ?1`,
    )
    .bind(RELEASE_ID)
    .first();
  if (!row || !row.filename || !Number(row.size_bytes)) {
    return null;
  }
  return {
    id: row.id,
    tag: row.tag,
    version: row.version,
    filename: row.filename,
    size_bytes: Number(row.size_bytes),
    sha256: String(row.sha256).toLowerCase(),
    published_at: row.published_at,
    channel: row.channel || 'experimental',
    checksums_text: row.checksums_text || '',
    synced_at: row.synced_at,
    last_checked_at: row.last_checked_at,
    sync_in_progress_until: row.sync_in_progress_until,
  };
}

async function acquireSyncLease(db, nowIso, leaseUntilIso, force) {
  if (force) {
    await db
      .prepare(
        `INSERT INTO release_state (
           id, tag, version, filename, size_bytes, sha256, published_at, channel,
           checksums_text, synced_at, last_checked_at, sync_in_progress_until
         ) VALUES (?1, '', '', '', 0, '', '', 'experimental', '', '', '', ?2)
         ON CONFLICT(id) DO UPDATE SET sync_in_progress_until = ?2`,
      )
      .bind(RELEASE_ID, leaseUntilIso)
      .run();
    return true;
  }
  const acquired = await db
    .prepare(
      `INSERT INTO release_state (
         id, tag, version, filename, size_bytes, sha256, published_at, channel,
         checksums_text, synced_at, last_checked_at, sync_in_progress_until
       ) VALUES (?1, '', '', '', 0, '', '', 'experimental', '', '', '', ?2)
       ON CONFLICT(id) DO UPDATE SET sync_in_progress_until = ?2
       WHERE sync_in_progress_until IS NULL OR sync_in_progress_until < ?3
       RETURNING id`,
    )
    .bind(RELEASE_ID, leaseUntilIso, nowIso)
    .first();
  return Boolean(acquired);
}

async function releaseSyncLease(db, lastCheckedAt = null) {
  if (lastCheckedAt) {
    await db
      .prepare(
        `UPDATE release_state
         SET sync_in_progress_until = NULL, last_checked_at = ?2
         WHERE id = ?1`,
      )
      .bind(RELEASE_ID, lastCheckedAt)
      .run();
  } else {
    await db
      .prepare('UPDATE release_state SET sync_in_progress_until = NULL WHERE id = ?1')
      .bind(RELEASE_ID)
      .run();
  }
}

async function discoverLatestGitHubRelease() {
  const latestRes = await fetch(`${GITHUB_REPO}/releases/latest`, {
    method: 'GET',
    redirect: 'manual',
    headers: { 'User-Agent': GITHUB_UA },
  });
  const location = latestRes.headers.get('Location') || '';
  const tag = extractReleaseTagFromLocation(location);
  if (!tag) {
    throw new Error(`Unable to resolve latest release tag (status=${latestRes.status})`);
  }

  const tagEnc = encodeURIComponent(tag);
  const sumsRes = await fetch(`${GITHUB_REPO}/releases/download/${tagEnc}/SHA256SUMS.txt`, {
    redirect: 'follow',
    headers: { 'User-Agent': GITHUB_UA },
  });
  if (!sumsRes.ok) {
    throw new Error(`Failed to fetch SHA256SUMS.txt for ${tag} (status=${sumsRes.status})`);
  }
  const sumsText = await sumsRes.text();
  const chosen = parseChecksumsText(sumsText);
  if (!chosen) {
    throw new Error(`No valid Windows release archive found in SHA256SUMS.txt for ${tag}`);
  }
  return {
    tag,
    version: tag,
    filename: chosen.filename,
    sha256: chosen.sha256,
    channel: 'experimental',
    publishedAt: formatPublishedDate(tag, sumsRes.headers.get('Last-Modified')),
    sumsText: sumsText.trim() + '\n',
  };
}

export async function syncLatestFromGitHub(env, { force = false, explicit = null } = {}) {
  const nowIso = new Date().toISOString();
  const leaseUntilIso = new Date(Date.now() + SYNC_LEASE_MS).toISOString();
  const acquired = await acquireSyncLease(env.QUOTA_DB, nowIso, leaseUntilIso, force);
  if (!acquired) {
    return { ok: true, skipped: true, reason: 'sync_in_progress' };
  }

  let advanced = false;
  try {
    const resolved = explicit
      ? {
          tag: explicit.tag,
          version: explicit.version,
          filename: explicit.filename,
          sha256: explicit.sha256.toLowerCase(),
          channel: explicit.channel || 'experimental',
          publishedAt: formatPublishedDate(explicit.tag, null),
          sumsText: `${explicit.sha256.toLowerCase()}  ${explicit.filename}\n`,
        }
      : await discoverLatestGitHubRelease();

    const current = await readReleaseState(env.QUOTA_DB);
    const targetZipKey = `${PREFIX}/${resolved.filename}`;
    if (
      !force &&
      current &&
      current.tag === resolved.tag &&
      current.filename === resolved.filename &&
      current.sha256 === resolved.sha256
    ) {
      const existingHead = await env.RELEASES.head(targetZipKey);
      if (existingHead) {
        const checkedAt = new Date().toISOString();
        await releaseSyncLease(env.QUOTA_DB, checkedAt);
        advanced = true;
        return {
          ok: true,
          changed: false,
          key: targetZipKey,
          tag: resolved.tag,
          sizeBytes: existingHead.size,
        };
      }
    }

    const existing = await env.RELEASES.list({ prefix: `${PREFIX}/` });
    const existingTotal = existing.objects.reduce((sum, obj) => sum + obj.size, 0);

    const sourceUrl = `${GITHUB_REPO}/releases/download/${encodeURIComponent(resolved.tag)}/${encodeURIComponent(resolved.filename)}`;
    const upstream = await fetch(sourceUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': GITHUB_UA },
    });
    if (!upstream.ok || !upstream.body) {
      throw new Error(
        `Upstream archive fetch failed (${upstream.status}) for ${resolved.filename}`,
      );
    }
    const contentLength = Number(upstream.headers.get('Content-Length') || '0');
    if (!Number.isFinite(contentLength) || contentLength <= 0) {
      throw new Error(`Missing Content-Length for ${resolved.filename}`);
    }

    const reusableSize = existing.objects
      .filter((obj) => obj.key === targetZipKey)
      .reduce((sum, obj) => sum + obj.size, 0);
    if (existingTotal - reusableSize + contentLength > MAX_BUCKET_BYTES) {
      throw new Error(`Bucket storage limit exceeded (${MAX_BUCKET_BYTES} bytes max)`);
    }

    if (typeof crypto.DigestStream === 'function') {
      const [r2Branch, hashBranch] = upstream.body.tee();
      const fixed = new FixedLengthStream(contentLength);
      const digestStream = new crypto.DigestStream('SHA-256');
      const [, , digestResult] = await Promise.all([
        r2Branch.pipeTo(fixed.writable),
        env.RELEASES.put(targetZipKey, fixed.readable, {
          httpMetadata: {
            contentType: 'application/zip',
            cacheControl: 'public, max-age=31536000, immutable',
          },
        }),
        hashBranch.pipeTo(digestStream).then(() => digestStream.digest),
      ]);
      const actualSha = bytesToHex(digestResult);
      if (actualSha !== resolved.sha256) {
        await env.RELEASES.delete(targetZipKey);
        throw new Error(
          `SHA-256 mismatch for ${resolved.filename}: expected ${resolved.sha256}, got ${actualSha}`,
        );
      }
    } else {
      const fixed = new FixedLengthStream(contentLength);
      await Promise.all([
        upstream.body.pipeTo(fixed.writable),
        env.RELEASES.put(targetZipKey, fixed.readable, {
          httpMetadata: {
            contentType: 'application/zip',
            cacheControl: 'public, max-age=31536000, immutable',
          },
        }),
      ]);
    }

    const publishedAt = formatPublishedDate(resolved.tag, upstream.headers.get('Last-Modified'));
    const canonicalSums = `${resolved.sha256}  ${resolved.filename}\n`;
    await env.RELEASES.put(`${PREFIX}/SHA256SUMS.txt`, canonicalSums, {
      httpMetadata: {
        contentType: 'text/plain; charset=utf-8',
        cacheControl: 'public, max-age=300',
      },
    });

    const r2Manifest = {
      version: resolved.version,
      filename: resolved.filename,
      sizeBytes: contentLength,
      sha256: resolved.sha256,
      downloadUrl: `${PUBLIC_ORIGIN}/${PREFIX}/${resolved.filename}`,
      checksumsUrl: `${PUBLIC_ORIGIN}/${PREFIX}/SHA256SUMS.txt`,
      publishedAt,
      channel: resolved.channel,
    };
    await env.RELEASES.put(`${PREFIX}/latest.json`, JSON.stringify(r2Manifest, null, 2) + '\n', {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'public, max-age=300',
      },
    });

    const completedAt = new Date().toISOString();
    await env.QUOTA_DB.prepare(
      `INSERT INTO release_state (
         id, tag, version, filename, size_bytes, sha256, published_at, channel,
         checksums_text, synced_at, last_checked_at, sync_in_progress_until
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, NULL)
       ON CONFLICT(id) DO UPDATE SET
         tag = excluded.tag,
         version = excluded.version,
         filename = excluded.filename,
         size_bytes = excluded.size_bytes,
         sha256 = excluded.sha256,
         published_at = excluded.published_at,
         channel = excluded.channel,
         checksums_text = excluded.checksums_text,
         synced_at = excluded.synced_at,
         last_checked_at = excluded.last_checked_at,
         sync_in_progress_until = NULL`,
    )
      .bind(
        RELEASE_ID,
        resolved.tag,
        resolved.version,
        resolved.filename,
        contentLength,
        resolved.sha256,
        publishedAt,
        resolved.channel,
        canonicalSums,
        completedAt,
      )
      .run();
    advanced = true;

    const staleKeys = existing.objects
      .map((obj) => obj.key)
      .filter((key) => key !== targetZipKey && key.endsWith('.zip'));
    if (staleKeys.length > 0) {
      await env.RELEASES.delete(staleKeys);
    }

    console.log(
      JSON.stringify({
        event: 'release_synced',
        tag: resolved.tag,
        key: targetZipKey,
        sizeBytes: contentLength,
        sha256: resolved.sha256,
        deletedOld: staleKeys,
      }),
    );
    return {
      ok: true,
      changed: true,
      tag: resolved.tag,
      key: targetZipKey,
      sizeBytes: contentLength,
      sha256: resolved.sha256,
      deletedOld: staleKeys,
    };
  } finally {
    if (!advanced) {
      await releaseSyncLease(env.QUOTA_DB).catch((err) =>
        console.error(JSON.stringify({ event: 'sync_lease_release_error', error: String(err) })),
      );
    }
  }
}

function redirectToGithub(target, releaseRow, decision, remainingBytes) {
  const location =
    target.kind === 'zip'
      ? `${GITHUB_REPO}/releases/download/${encodeURIComponent(target.version)}/${encodeURIComponent(target.filename)}`
      : releaseRow?.tag
        ? `${GITHUB_REPO}/releases/download/${encodeURIComponent(releaseRow.tag)}/SHA256SUMS.txt`
        : `${GITHUB_REPO}/releases/latest/download/SHA256SUMS.txt`;
  const trafficRoute = decision.reason === 'canary_throttle' ? 'github-canary' : 'github-limit';
  const headers = new Headers(corsHeaders());
  headers.set('Location', location);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Traffic-Route', trafficRoute);
  headers.set('X-Canary-Percent', String(decision.githubSharePercent));
  headers.set('X-Quota-Fallback', decision.reason);
  if (remainingBytes !== null) {
    headers.set('X-Quota-Remaining-Bytes', String(remainingBytes));
  }
  return new Response(null, { status: 302, headers });
}

function resolvePublicTarget(pathname) {
  if (pathname === `/${PREFIX}/latest.json`) {
    return { kind: 'manifest', key: `${PREFIX}/latest.json`, cacheControl: 'no-store' };
  }
  if (pathname === `/${PREFIX}/SHA256SUMS.txt`) {
    return {
      kind: 'checksums',
      key: `${PREFIX}/SHA256SUMS.txt`,
      cacheControl: 'public, max-age=300',
    };
  }
  const match = ZIP_RE.exec(pathname);
  if (match) {
    return {
      kind: 'zip',
      key: `${PREFIX}/${match[1]}`,
      filename: match[1],
      version: match[2],
      cacheControl: 'public, max-age=31536000, immutable',
    };
  }
  return null;
}

async function handleAdminSync(request, env) {
  const authorized = await verifyBearerToken(request.headers.get('Authorization'), env.SYNC_TOKEN);
  if (!authorized) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  let body = {};
  const rawText = await request.text();
  if (rawText.trim()) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ error: 'invalid_json' }, 400);
    }
  }

  let explicit = null;
  if (body && typeof body === 'object' && body.tag) {
    const { tag, version, filename, sha256, channel = 'experimental' } = body;
    if (
      typeof tag !== 'string' ||
      !TAG_RE.test(tag) ||
      typeof version !== 'string' ||
      !TAG_RE.test(version) ||
      typeof filename !== 'string' ||
      !FILENAME_RE.test(filename) ||
      typeof sha256 !== 'string' ||
      !SHA256_RE.test(sha256) ||
      typeof channel !== 'string'
    ) {
      return jsonResponse({ error: 'invalid_parameters' }, 400);
    }
    explicit = { tag, version, filename, sha256, channel };
  }

  try {
    const result = await syncLatestFromGitHub(env, { force: true, explicit });
    return jsonResponse(result, 200);
  } catch (err) {
    console.error(JSON.stringify({ event: 'admin_sync_error', error: String(err) }));
    return jsonResponse({ error: 'sync_failed', detail: String(err) }, 502);
  }
}

function isReleaseCheckStale(releaseRow) {
  if (!releaseRow || !releaseRow.last_checked_at) return true;
  const lastMs = Date.parse(releaseRow.last_checked_at);
  if (Number.isNaN(lastMs)) return true;
  return Date.now() - lastMs > STALE_CHECK_MS;
}

async function handleManifest(request, env, ctx, usage, decision, remainingBytes) {
  let releaseRow;
  try {
    releaseRow = await readReleaseState(env.QUOTA_DB);
  } catch (err) {
    console.error(JSON.stringify({ event: 'release_state_read_error', error: String(err) }));
    return jsonResponse({ error: 'release_state_unavailable' }, 503);
  }

  if (!releaseRow) {
    // Cold-seed D1 directly from GitHub releases/latest on first request.
    try {
      await syncLatestFromGitHub(env, { force: false });
      releaseRow = await readReleaseState(env.QUOTA_DB);
    } catch (err) {
      console.error(JSON.stringify({ event: 'cold_seed_sync_error', error: String(err) }));
    }
  } else if (isReleaseCheckStale(releaseRow)) {
    ctx.waitUntil(
      syncLatestFromGitHub(env).catch((err) =>
        console.error(JSON.stringify({ event: 'background_sync_error', error: String(err) })),
      ),
    );
  }

  if (!releaseRow) {
    // Fallback to R2 latest.json only if we still have R2 budget.
    if (decision.githubSharePercent < 100) {
      const obj = await env.RELEASES.get(`${PREFIX}/latest.json`);
      if (obj) {
        const raw = await obj.json();
        const fallbackRow = {
          tag: raw.version,
          version: raw.version,
          filename: raw.filename,
          size_bytes: raw.sizeBytes,
          sha256: raw.sha256,
          published_at: raw.publishedAt || '',
          channel: raw.channel || 'experimental',
        };
        releaseRow = fallbackRow;
      }
    }
  }

  if (!releaseRow) {
    return jsonResponse({ error: 'release_unavailable' }, 503);
  }

  const trafficRoute =
    decision.route === 'r2'
      ? 'r2'
      : decision.reason === 'canary_throttle'
        ? 'github-canary'
        : 'github-limit';
  const manifest = buildManifest(releaseRow, decision.route, decision.githubSharePercent);
  const headers = {
    'X-Traffic-Route': trafficRoute,
    'X-Canary-Percent': String(decision.githubSharePercent),
    'X-Quota-Remaining-Bytes': String(remainingBytes),
  };
  if (request.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...corsHeaders(),
        ...headers,
      },
    });
  }
  return jsonResponse(manifest, 200, headers);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/_admin/sync') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      }
      return handleAdminSync(request, env);
    }

    if (request.method === 'OPTIONS' && pathname.startsWith(`/${PREFIX}/`)) {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const month = utcMonthKey();
    const clientIp = request.headers.get('CF-Connecting-IP') || '';

    if (pathname === `/${PREFIX}/quota`) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
      }
      try {
        const [usage, releaseRow, bucket] = await Promise.all([
          readUsage(env.QUOTA_DB, month),
          readReleaseState(env.QUOTA_DB),
          computeVisitorBucket(month, clientIp),
        ]);
        const decision = selectTrafficRoute(usage, bucket);
        const remainingBytes = Math.max(0, MONTHLY_BYTE_LIMIT - usage.bytes_served);
        const percentUsed = Number(((usage.bytes_served / MONTHLY_BYTE_LIMIT) * 100).toFixed(4));
        return jsonResponse({
          month,
          limitBytes: MONTHLY_BYTE_LIMIT,
          bytesServed: usage.bytes_served,
          remainingBytes,
          percentUsed,
          requests: usage.requests,
          requestLimit: MONTHLY_REQUEST_LIMIT,
          tripped: decision.githubSharePercent >= 100,
          updatedAt: usage.updated_at,
          canary: {
            active: decision.githubSharePercent > 0 && decision.githubSharePercent < 100,
            mode: decision.mode,
            githubSharePercent: decision.githubSharePercent,
            canaryStartBytes: Math.floor(MONTHLY_BYTE_LIMIT * 0.5),
            hardStopBytes: Math.floor(MONTHLY_BYTE_LIMIT * 0.98),
            yourBucket: bucket,
            yourRoute: decision.route,
          },
          latestRelease: releaseRow
            ? {
                tag: releaseRow.tag,
                version: releaseRow.version,
                filename: releaseRow.filename,
                sizeBytes: releaseRow.size_bytes,
                sha256: releaseRow.sha256,
                publishedAt: releaseRow.published_at,
                syncedAt: releaseRow.synced_at,
                lastCheckedAt: releaseRow.last_checked_at,
              }
            : null,
        });
      } catch (err) {
        console.error(JSON.stringify({ event: 'quota_read_error', error: String(err) }));
        return jsonResponse({ error: 'quota_unavailable' }, 503);
      }
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed\n', {
        status: 405,
        headers: { Allow: 'GET, HEAD, OPTIONS', 'Cache-Control': 'no-store' },
      });
    }

    const target = resolvePublicTarget(pathname);
    if (!target) {
      return new Response('Not Found\n', {
        status: 404,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    let usage;
    let bucket;
    try {
      [usage, bucket] = await Promise.all([
        readUsage(env.QUOTA_DB, month),
        computeVisitorBucket(month, clientIp),
      ]);
    } catch (err) {
      console.error(JSON.stringify({ event: 'quota_db_error_fail_closed', error: String(err) }));
      if (target.kind === 'manifest') {
        return jsonResponse({ error: 'quota_unavailable' }, 503);
      }
      return redirectToGithub(
        target,
        null,
        {
          route: 'github',
          githubSharePercent: 100,
          mode: 'github-only',
          reason: 'quota_unavailable',
        },
        null,
      );
    }

    const decision = selectTrafficRoute(usage, bucket);
    const remainingBytes = Math.max(0, MONTHLY_BYTE_LIMIT - usage.bytes_served);

    if (target.kind === 'manifest') {
      return handleManifest(request, env, ctx, usage, decision, remainingBytes);
    }

    if (decision.route === 'github') {
      let releaseRow = null;
      if (target.kind === 'checksums') {
        releaseRow = await readReleaseState(env.QUOTA_DB).catch(() => null);
      }
      console.log(
        JSON.stringify({
          event: 'traffic_routed_to_github',
          month,
          path: pathname,
          mode: decision.mode,
          githubSharePercent: decision.githubSharePercent,
          reason: decision.reason,
        }),
      );
      return redirectToGithub(target, releaseRow, decision, remainingBytes);
    }

    if (request.method === 'HEAD') {
      const head = await env.RELEASES.head(target.key);
      if (!head) {
        return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
      }
      ctx.waitUntil(
        recordUsage(env.QUOTA_DB, month, 0).catch((err) =>
          console.error(JSON.stringify({ event: 'quota_head_record_error', error: String(err) })),
        ),
      );
      const headers = new Headers(corsHeaders());
      head.writeHttpMetadata(headers);
      headers.set('etag', head.httpEtag);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Content-Length', String(head.size));
      headers.set('Cache-Control', target.cacheControl);
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('X-Traffic-Route', 'r2');
      headers.set('X-Canary-Percent', String(decision.githubSharePercent));
      headers.set('X-Quota-Remaining-Bytes', String(remainingBytes));
      return new Response(null, { status: 200, headers });
    }

    const rangeHeaders = request.headers.has('If-Range') ? undefined : request.headers;
    let object;
    try {
      object = await env.RELEASES.get(target.key, { range: rangeHeaders });
    } catch (error) {
      if (error instanceof Error && error.message.endsWith('(10039)')) {
        const head = await env.RELEASES.head(target.key);
        if (!head) {
          return new Response('Not Found\n', {
            status: 404,
            headers: { 'Cache-Control': 'no-store' },
          });
        }
        return new Response('Range Not Satisfiable\n', {
          status: 416,
          headers: { 'Content-Range': `bytes */${head.size}`, ...corsHeaders() },
        });
      }
      throw error;
    }

    if (!object) {
      return new Response('Not Found\n', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }

    const range = object.range;
    const isPartial =
      range &&
      'offset' in range &&
      typeof range.offset === 'number' &&
      typeof range.length === 'number' &&
      range.length > 0 &&
      range.length < object.size;
    const servedBytes = isPartial ? range.length : object.size;

    let updated;
    try {
      updated = await recordUsage(env.QUOTA_DB, month, servedBytes);
    } catch (err) {
      console.error(JSON.stringify({ event: 'quota_write_error_fail_closed', error: String(err) }));
      object.body?.cancel?.();
      return redirectToGithub(
        target,
        null,
        {
          route: 'github',
          githubSharePercent: 100,
          mode: 'github-only',
          reason: 'quota_unavailable',
        },
        remainingBytes,
      );
    }

    const headers = new Headers(corsHeaders());
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', target.cacheControl);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Traffic-Route', 'r2');
    headers.set('X-Canary-Percent', String(decision.githubSharePercent));
    headers.set(
      'X-Quota-Remaining-Bytes',
      String(Math.max(0, MONTHLY_BYTE_LIMIT - updated.bytes_served)),
    );
    if (isPartial) {
      const end = range.offset + range.length - 1;
      headers.set('Content-Range', `bytes ${range.offset}-${end}/${object.size}`);
      headers.set('Content-Length', String(range.length));
      return new Response(object.body, { status: 206, headers });
    }
    headers.set('Content-Length', String(object.size));
    return new Response(object.body, { status: 200, headers });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      syncLatestFromGitHub(env)
        .then((res) => console.log(JSON.stringify({ event: 'cron_sync_complete', ...res })))
        .catch((err) =>
          console.error(
            JSON.stringify({
              event: 'cron_sync_error',
              cron: event?.cron ?? null,
              error: String(err),
            }),
          ),
        ),
    );
  },
};
