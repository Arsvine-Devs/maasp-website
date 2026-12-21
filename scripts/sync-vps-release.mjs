#!/usr/bin/env node
/**
 * Mirror the latest MaaSilverPalace Windows release to the Arsvine VPS CDN
 * and remove older release archives so only the latest version is hosted.
 *
 * Usage:
 *   node scripts/sync-vps-release.mjs --zip <path> --sums <path> --version 20261221 [--host alice] [--dry-run]
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

function parseArgs(argv) {
  const opts = { host: 'alice', channel: 'experimental', dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--zip') opts.zip = argv[++i];
    else if (arg === '--sums') opts.sums = argv[++i];
    else if (arg === '--version') opts.version = argv[++i];
    else if (arg === '--host') opts.host = argv[++i];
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

const opts = parseArgs(process.argv.slice(2));
const filename = basename(opts.zip);
if (!/^MaaSilverPalace-win-x86_64-[A-Za-z0-9._-]+\.zip$/.test(filename)) {
  throw new Error(`Unexpected archive filename: ${filename}`);
}
const sizeBytes = statSync(opts.zip).size;
const sha256 = createHash('sha256').update(readFileSync(opts.zip)).digest('hex');
const sumsContent = opts.sums
  ? readFileSync(opts.sums, 'utf8').trim() + '\n'
  : `${sha256}  ${filename}\n`;

const cdnBase = 'https://cdn.arsvine.com/media/maasp';
const manifest = {
  version: opts.version,
  filename,
  sizeBytes,
  sha256,
  downloadUrl: `${cdnBase}/${filename}`,
  checksumsUrl: `${cdnBase}/SHA256SUMS.txt`,
  publishedAt: new Date().toISOString().slice(0, 10),
  channel: opts.channel,
};

console.log(JSON.stringify(manifest, null, 2));
if (opts.dryRun) {
  console.log('[sync-vps-release] dry-run complete.');
  process.exit(0);
}

const remoteDir = '/var/lib/arsvine-web/media/production/public/maasp';
const remoteStage = '/tmp/maasp-cdn-stage';

execFileSync('ssh', [opts.host, `rm -rf ${remoteStage} && mkdir -p ${remoteStage}`], {
  stdio: 'inherit',
});
execFileSync('scp', [opts.zip, `${opts.host}:${remoteStage}/${filename}`], { stdio: 'inherit' });
execFileSync('ssh', [opts.host, `cat > ${remoteStage}/SHA256SUMS.txt`], {
  input: sumsContent,
  stdio: ['pipe', 'inherit', 'inherit'],
});
execFileSync('ssh', [opts.host, `cat > ${remoteStage}/latest.json`], {
  input: JSON.stringify(manifest, null, 2) + '\n',
  stdio: ['pipe', 'inherit', 'inherit'],
});

const finalizeCmd = [
  'set -euo pipefail',
  `install -d -m 2750 -o root -g ars-web-media-live ${remoteDir}`,
  `install -m 0640 -o root -g ars-web-media-live ${remoteStage}/${filename} ${remoteDir}/.${filename}.tmp`,
  `mv -f ${remoteDir}/.${filename}.tmp ${remoteDir}/${filename}`,
  `install -m 0640 -o root -g ars-web-media-live ${remoteStage}/SHA256SUMS.txt ${remoteDir}/.SHA256SUMS.txt.tmp`,
  `mv -f ${remoteDir}/.SHA256SUMS.txt.tmp ${remoteDir}/SHA256SUMS.txt`,
  `install -m 0640 -o root -g ars-web-media-live ${remoteStage}/latest.json ${remoteDir}/.latest.json.tmp`,
  `mv -f ${remoteDir}/.latest.json.tmp ${remoteDir}/latest.json`,
  `for old in ${remoteDir}/MaaSilverPalace-win-x86_64-*.zip; do [ "$old" = "${remoteDir}/${filename}" ] || rm -f "$old"; done`,
  `rm -rf ${remoteStage}`,
  `ls -la ${remoteDir}`,
].join(' && ');

execFileSync('ssh', [opts.host, finalizeCmd], { stdio: 'inherit' });
console.log('[sync-vps-release] VPS CDN mirror updated successfully.');
