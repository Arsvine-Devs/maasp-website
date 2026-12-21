#!/usr/bin/env node
/**
 * Upload the latest MaaSilverPalace Windows release to Cloudflare R2 (S3 API, AWS SigV4)
 * and remove older release archives under the same prefix so only the latest version is hosted.
 *
 * Required environment variables (non-dry-run):
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 * Optional:
 *   R2_BUCKET (default: arsvine-releases)
 *   R2_PUBLIC_ORIGIN (default: https://dl.arsvine.com)
 *   R2_PREFIX (default: maasp)
 *
 * Usage:
 *   node scripts/sync-r2-release.mjs --zip <path> --version 20261221 [--sums <path>] [--channel experimental] [--dry-run]
 */

import { createHash, createHmac } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

function parseArgs(argv) {
  const opts = { channel: 'experimental', dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--zip') opts.zip = argv[++i];
    else if (arg === '--sums') opts.sums = argv[++i];
    else if (arg === '--version') opts.version = argv[++i];
    else if (arg === '--channel') opts.channel = argv[++i];
    else if (arg === '--dry-run') opts.dryRun = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!opts.zip || !opts.version) {
    throw new Error('Required: --zip <file.zip> --version <stamp>');
  }
  if (!/^[A-Za-z0-9._-]+$/.test(opts.version)) {
    throw new Error(`Invalid version: ${opts.version}`);
  }
  return opts;
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeS3Path(key) {
  return key.split('/').map(encodeRfc3986).join('/');
}

function canonicalQuery(params) {
  return Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');
}

function formatAmzDate(date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

async function r2Request({
  accountId,
  accessKeyId,
  secretAccessKey,
  bucket,
  method,
  objectKey = '',
  query = {},
  body = Buffer.alloc(0),
  contentType,
  cacheControl,
}) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = objectKey
    ? `/${encodeRfc3986(bucket)}/${encodeS3Path(objectKey)}`
    : `/${encodeRfc3986(bucket)}`;
  const qs = canonicalQuery(query);
  const url = `https://${host}${canonicalUri}${qs ? `?${qs}` : ''}`;

  const now = new Date();
  const amzDate = formatAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const payloadHash = sha256Hex(body);

  const headers = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;
  if (cacheControl) headers['cache-control'] = cacheControl;

  const sortedNames = Object.keys(headers).sort();
  const canonicalHeaders = sortedNames.map((name) => `${name}:${headers[name]}\n`).join('');
  const signedHeaders = sortedNames.join(';');
  const canonicalRequest = [
    method,
    canonicalUri,
    qs,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const fetchHeaders = { ...headers };
  delete fetchHeaders.host;
  fetchHeaders.authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(url, {
    method,
    headers: fetchHeaders,
    body: method === 'GET' || method === 'HEAD' || method === 'DELETE' ? undefined : body,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `R2 ${method} ${objectKey || bucket} failed (${response.status}): ${detail.slice(0, 400)}`,
    );
  }
  return response;
}

const MAX_BUCKET_BYTES = 8 * 1024 * 1024 * 1024; // 8 GiB storage guard (< 10 GB free tier)

function extractXmlEntries(xml) {
  const entries = [];
  const blockPattern = /<Contents>([\s\S]*?)<\/Contents>/g;
  let block;
  while ((block = blockPattern.exec(xml)) !== null) {
    const keyMatch = /<Key>([^<]+)<\/Key>/.exec(block[1]);
    const sizeMatch = /<Size>(\d+)<\/Size>/.exec(block[1]);
    if (!keyMatch) continue;
    const key = keyMatch[1]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
    entries.push({ key, size: sizeMatch ? Number(sizeMatch[1]) : 0 });
  }
  return entries;
}

const opts = parseArgs(process.argv.slice(2));
const filename = basename(opts.zip);
if (!/^MaaSilverPalace-win-x86_64-[A-Za-z0-9._-]+\.zip$/.test(filename)) {
  throw new Error(`Unexpected archive filename: ${filename}`);
}

const bucket = process.env.R2_BUCKET || 'arsvine-releases';
const publicOrigin = (process.env.R2_PUBLIC_ORIGIN || 'https://dl.arsvine.com').replace(/\/+$/, '');
const prefix = (process.env.R2_PREFIX || 'maasp').replace(/^\/+|\/+$/g, '');

const zipBuffer = readFileSync(opts.zip);
const sizeBytes = statSync(opts.zip).size;
const sha256 = sha256Hex(zipBuffer);
const sumsContent = opts.sums
  ? readFileSync(opts.sums, 'utf8').trim() + '\n'
  : `${sha256}  ${filename}\n`;

const manifest = {
  version: opts.version,
  filename,
  sizeBytes,
  sha256,
  downloadUrl: `${publicOrigin}/${prefix}/${filename}`,
  checksumsUrl: `${publicOrigin}/${prefix}/SHA256SUMS.txt`,
  publishedAt: new Date().toISOString().slice(0, 10),
  channel: opts.channel,
};

console.log(JSON.stringify({ bucket, prefix, ...manifest }, null, 2));
if (opts.dryRun) {
  console.log('[sync-r2-release] dry-run complete.');
  process.exit(0);
}

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
if (!accountId || !accessKeyId || !secretAccessKey) {
  throw new Error('Missing R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, or R2_SECRET_ACCESS_KEY');
}

const r2Auth = { accountId, accessKeyId, secretAccessKey, bucket };
const zipKey = `${prefix}/${filename}`;
const sumsKey = `${prefix}/SHA256SUMS.txt`;
const manifestKey = `${prefix}/latest.json`;

const listRes = await r2Request({
  ...r2Auth,
  method: 'GET',
  query: { 'list-type': '2', prefix: `${prefix}/` },
});
const existingEntries = extractXmlEntries(await listRes.text());
const existingTotal = existingEntries.reduce((sum, item) => sum + item.size, 0);
const reusableSize = existingEntries
  .filter((item) => item.key === zipKey)
  .reduce((sum, item) => sum + item.size, 0);
if (existingTotal - reusableSize + sizeBytes > MAX_BUCKET_BYTES) {
  throw new Error(`Bucket storage limit exceeded (${MAX_BUCKET_BYTES} bytes max)`);
}

await r2Request({
  ...r2Auth,
  method: 'PUT',
  objectKey: zipKey,
  body: zipBuffer,
  contentType: 'application/zip',
  cacheControl: 'public, max-age=31536000, immutable',
});
await r2Request({
  ...r2Auth,
  method: 'PUT',
  objectKey: sumsKey,
  body: Buffer.from(sumsContent, 'utf8'),
  contentType: 'text/plain; charset=utf-8',
  cacheControl: 'public, max-age=300',
});
await r2Request({
  ...r2Auth,
  method: 'PUT',
  objectKey: manifestKey,
  body: Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8'),
  contentType: 'application/json',
  cacheControl: 'public, max-age=300',
});

for (const item of existingEntries) {
  if (
    item.key !== zipKey &&
    item.key.startsWith(`${prefix}/MaaSilverPalace-win-x86_64-`) &&
    item.key.endsWith('.zip')
  ) {
    await r2Request({ ...r2Auth, method: 'DELETE', objectKey: item.key });
    console.log(`[sync-r2-release] deleted stale archive: ${item.key}`);
  }
}

console.log('[sync-r2-release] Cloudflare R2 release updated successfully.');
