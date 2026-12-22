/**
 * Zero-bill Cloudflare R2 release gateway with an atomic D1 monthly traffic circuit breaker.
 *
 * Enforces an 8 GiB / 500,000 request monthly ceiling per UTC month (fail-closed):
 * once tripped, R2 reads stop completely — /maasp/latest.json returns 503 so
 * maasp.arsvine.com falls back to GitHub Releases, and archive / checksum links
 * 302 redirect straight to GitHub Releases.
 */

const MONTHLY_BYTE_LIMIT = 8 * 1024 * 1024 * 1024; // 8 GiB
const MONTHLY_REQUEST_LIMIT = 500_000;
const MAX_BUCKET_BYTES = 8 * 1024 * 1024 * 1024; // 8 GiB storage guard (< 10 GB free tier)
const ALLOWED_ORIGIN = 'https://maasp.arsvine.com';
const PUBLIC_ORIGIN = 'https://dl.arsvine.com';
const GITHUB_REPO = 'https://github.com/ArsvineZhu/MaaSilverPalace';
const PREFIX = 'maasp';
const ZIP_RE =
  /^\/maasp\/(MaaSilverPalace-win-x86_64-([A-Za-z0-9._-]+?)(?:-(?:online|full))?\.zip)$/;
const FILENAME_RE = /^MaaSilverPalace-win-x86_64-[A-Za-z0-9._-]+\.zip$/;
const TAG_RE = /^[A-Za-z0-9._-]+$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

function utcMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Expose-Headers':
      'Accept-Ranges, Content-Range, Content-Length, ETag, X-Quota-Remaining-Bytes',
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

function isQuotaExceeded(usage) {
  return (
    usage.tripped === 1 ||
    usage.bytes_served >= MONTHLY_BYTE_LIMIT ||
    usage.requests >= MONTHLY_REQUEST_LIMIT
  );
}

function quotaFallback(target, usage, reason = 'monthly_quota_exceeded') {
  if (target.kind === 'manifest') {
    return jsonResponse(
      {
        error: reason,
        month: usage?.month ?? utcMonthKey(),
        limitBytes: MONTHLY_BYTE_LIMIT,
        bytesServed: usage?.bytes_served ?? null,
        requestLimit: MONTHLY_REQUEST_LIMIT,
      },
      503,
    );
  }
  const location =
    target.kind === 'zip'
      ? `${GITHUB_REPO}/releases/download/${encodeURIComponent(target.version)}/${encodeURIComponent(target.filename)}`
      : `${GITHUB_REPO}/releases/latest/download/SHA256SUMS.txt`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      'Cache-Control': 'no-store',
      'X-Quota-Fallback': reason,
      ...corsHeaders(),
    },
  });
}

function resolvePublicTarget(pathname) {
  if (pathname === `/${PREFIX}/latest.json`) {
    return { kind: 'manifest', key: `${PREFIX}/latest.json`, cacheControl: 'public, max-age=300' };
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

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400);
  }
  const { tag, version, filename, sha256, channel = 'experimental' } = body ?? {};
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

  const existing = await env.RELEASES.list({ prefix: `${PREFIX}/` });
  const existingTotal = existing.objects.reduce((sum, obj) => sum + obj.size, 0);

  const sourceUrl = `${GITHUB_REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(filename)}`;
  const upstream = await fetch(sourceUrl, { redirect: 'follow' });
  if (!upstream.ok || !upstream.body) {
    return jsonResponse({ error: 'upstream_fetch_failed', status: upstream.status }, 502);
  }
  const contentLength = Number(upstream.headers.get('Content-Length') || '0');
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return jsonResponse({ error: 'missing_content_length' }, 502);
  }
  const targetZipKey = `${PREFIX}/${filename}`;
  const reusableSize = existing.objects
    .filter((obj) => obj.key === targetZipKey)
    .reduce((sum, obj) => sum + obj.size, 0);
  if (existingTotal - reusableSize + contentLength > MAX_BUCKET_BYTES) {
    return jsonResponse(
      { error: 'bucket_storage_limit_exceeded', maxBytes: MAX_BUCKET_BYTES },
      507,
    );
  }

  // Stream directly from GitHub Releases into R2 with known length (zero Worker buffering).
  const fixed = new FixedLengthStream(contentLength);
  const pipePromise = upstream.body.pipeTo(fixed.writable);
  await Promise.all([
    pipePromise,
    env.RELEASES.put(targetZipKey, fixed.readable, {
      httpMetadata: {
        contentType: 'application/zip',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    }),
  ]);

  const normalizedSha = sha256.toLowerCase();
  const sumsText = `${normalizedSha}  ${filename}\n`;
  await env.RELEASES.put(`${PREFIX}/SHA256SUMS.txt`, sumsText, {
    httpMetadata: {
      contentType: 'text/plain; charset=utf-8',
      cacheControl: 'public, max-age=300',
    },
  });

  const manifest = {
    version,
    filename,
    sizeBytes: contentLength,
    sha256: normalizedSha,
    downloadUrl: `${PUBLIC_ORIGIN}/${PREFIX}/${filename}`,
    checksumsUrl: `${PUBLIC_ORIGIN}/${PREFIX}/SHA256SUMS.txt`,
    publishedAt: new Date().toISOString().slice(0, 10),
    channel,
  };
  await env.RELEASES.put(`${PREFIX}/latest.json`, JSON.stringify(manifest, null, 2) + '\n', {
    httpMetadata: {
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'public, max-age=300',
    },
  });

  const staleKeys = existing.objects
    .map((obj) => obj.key)
    .filter((key) => key !== targetZipKey && key.endsWith('.zip'));
  if (staleKeys.length > 0) {
    await env.RELEASES.delete(staleKeys);
  }

  console.log(
    JSON.stringify({
      event: 'release_synced',
      key: targetZipKey,
      sizeBytes: contentLength,
      deletedOld: staleKeys,
    }),
  );
  return jsonResponse({
    ok: true,
    key: targetZipKey,
    sizeBytes: contentLength,
    deletedOld: staleKeys,
  });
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

    if (pathname === `/${PREFIX}/quota`) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
      }
      try {
        const month = utcMonthKey();
        const usage = await readUsage(env.QUOTA_DB, month);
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
          tripped: isQuotaExceeded(usage),
          updatedAt: usage.updated_at,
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

    const month = utcMonthKey();
    let usage;
    try {
      usage = await readUsage(env.QUOTA_DB, month);
    } catch (err) {
      console.error(JSON.stringify({ event: 'quota_db_error_fail_closed', error: String(err) }));
      return quotaFallback(target, null, 'quota_unavailable');
    }

    if (isQuotaExceeded(usage)) {
      console.log(
        JSON.stringify({
          event: 'quota_circuit_breaker_fallback',
          month,
          path: pathname,
          bytesServed: usage.bytes_served,
        }),
      );
      return quotaFallback(target, usage);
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
      headers.set(
        'X-Quota-Remaining-Bytes',
        String(Math.max(0, MONTHLY_BYTE_LIMIT - usage.bytes_served)),
      );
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
      return quotaFallback(target, usage, 'quota_unavailable');
    }

    const headers = new Headers(corsHeaders());
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', target.cacheControl);
    headers.set('X-Content-Type-Options', 'nosniff');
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
};
