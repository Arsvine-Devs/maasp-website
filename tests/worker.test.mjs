import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildManifest,
  computeGithubSharePercent,
  computeVisitorBucket,
  extractReleaseTagFromLocation,
  formatPublishedDate,
  parseChecksumsText,
  selectTrafficRoute,
} from '../worker/src/index.mjs';

const LIMIT_BYTES = 8 * 1024 * 1024 * 1024;
const LIMIT_REQUESTS = 500_000;

test('computeGithubSharePercent follows gradual ramp and hard stop thresholds', () => {
  const cases = [
    [0, 0, 0, 0],
    [0.499, 0, 0, 0],
    [0.5, 0, 0, 25],
    [0.649, 0, 0, 25],
    [0.65, 0, 0, 50],
    [0.799, 0, 0, 50],
    [0.8, 0, 0, 75],
    [0.899, 0, 0, 75],
    [0.9, 0, 0, 90],
    [0.979, 0, 0, 90],
    [0.98, 0, 0, 100],
    [1.0, 0, 0, 100],
    [0.1, 0.7, 0, 50],
    [0.1, 0.99, 0, 100],
    [0.05, 0.05, 1, 100],
  ];
  for (const [byteRatio, reqRatio, tripped, expected] of cases) {
    const got = computeGithubSharePercent({
      bytes_served: Math.ceil(LIMIT_BYTES * byteRatio),
      requests: Math.ceil(LIMIT_REQUESTS * reqRatio),
      tripped,
    });
    assert.equal(
      got,
      expected,
      `byteRatio=${byteRatio} reqRatio=${reqRatio} tripped=${tripped} -> expected ${expected}, got ${got}`,
    );
  }
  assert.equal(computeGithubSharePercent(null), 100);
});

test('computeVisitorBucket is deterministic, bounded, and reasonably uniform', async () => {
  const a = await computeVisitorBucket('2026-12', '203.0.113.42');
  const b = await computeVisitorBucket('2026-12', '203.0.113.42');
  assert.equal(a, b);
  assert.ok(Number.isInteger(a) && a >= 0 && a < 100);

  let below50 = 0;
  for (let i = 0; i < 500; i += 1) {
    const bucket = await computeVisitorBucket('2026-12', `198.51.100.${i}`);
    assert.ok(bucket >= 0 && bucket < 100);
    if (bucket < 50) below50 += 1;
  }
  assert.ok(below50 > 180 && below50 < 320, `expected uniform split around 250, got ${below50}`);
});

test('selectTrafficRoute shifts monotonically from r2 to github as usage grows', () => {
  const ratios = [0.1, 0.5, 0.65, 0.8, 0.9, 0.98];
  for (const bucket of [0, 24, 25, 49, 50, 74, 75, 89, 90, 99]) {
    let sawGithub = false;
    for (const ratio of ratios) {
      const decision = selectTrafficRoute(
        { bytes_served: Math.ceil(LIMIT_BYTES * ratio), requests: 10, tripped: 0 },
        bucket,
      );
      if (sawGithub) {
        assert.equal(decision.route, 'github', `bucket=${bucket} flipped back at ratio=${ratio}`);
      }
      if (decision.route === 'github') sawGithub = true;
    }
    assert.equal(sawGithub, true);
  }
});

test('extractReleaseTagFromLocation parses valid GitHub tag redirects', () => {
  assert.equal(
    extractReleaseTagFromLocation(
      'https://github.com/ArsvineZhu/MaaSilverPalace/releases/tag/20261222',
    ),
    '20261222',
  );
  assert.equal(
    extractReleaseTagFromLocation('/ArsvineZhu/MaaSilverPalace/releases/tag/v1.2.3-rc1'),
    'v1.2.3-rc1',
  );
  assert.equal(
    extractReleaseTagFromLocation('https://github.com/ArsvineZhu/MaaSilverPalace/releases'),
    null,
  );
  assert.equal(extractReleaseTagFromLocation(''), null);
});

test('parseChecksumsText prefers -online.zip and falls back to full archive', () => {
  const onlineSha = '9a211bea2728106a444425d2f353b4ed6d23834a344356b6ee672f5a6fb49ca0';
  const fullSha = 'bda567bbae041cc9f8ce88d6ae98087abff2d0859089c7d8f6882b21e89f161d';
  const both = `${fullSha}  MaaSilverPalace-win-x86_64-20261222.zip\n${onlineSha}  MaaSilverPalace-win-x86_64-20261222-online.zip\n`;
  assert.deepEqual(parseChecksumsText(both), {
    filename: 'MaaSilverPalace-win-x86_64-20261222-online.zip',
    sha256: onlineSha,
  });

  const onlyFull = `${fullSha} *MaaSilverPalace-win-x86_64-20261222.zip\n`;
  assert.deepEqual(parseChecksumsText(onlyFull), {
    filename: 'MaaSilverPalace-win-x86_64-20261222.zip',
    sha256: fullSha,
  });

  assert.equal(parseChecksumsText('invalid line\nzzzz  evil.exe\n'), null);
});

test('buildManifest emits valid R2 and GitHub URLs matching release metadata contract', () => {
  const row = {
    tag: '20261222',
    version: '20261222',
    filename: 'MaaSilverPalace-win-x86_64-20261222-online.zip',
    size_bytes: 32063653,
    sha256: '9a211bea2728106a444425d2f353b4ed6d23834a344356b6ee672f5a6fb49ca0',
    published_at: '2026-12-22',
    channel: 'experimental',
  };

  const r2 = buildManifest(row, 'r2', 25);
  assert.equal(
    r2.downloadUrl,
    'https://dl.arsvine.com/maasp/MaaSilverPalace-win-x86_64-20261222-online.zip',
  );
  assert.equal(r2.checksumsUrl, 'https://dl.arsvine.com/maasp/SHA256SUMS.txt');
  assert.equal(r2.route, 'r2');
  assert.equal(r2.canaryPercent, 25);

  const gh = buildManifest(row, 'github', 75);
  assert.equal(
    gh.downloadUrl,
    'https://github.com/ArsvineZhu/MaaSilverPalace/releases/download/20261222/MaaSilverPalace-win-x86_64-20261222-online.zip',
  );
  assert.equal(
    gh.checksumsUrl,
    'https://github.com/ArsvineZhu/MaaSilverPalace/releases/download/20261222/SHA256SUMS.txt',
  );
  assert.equal(gh.route, 'github');
  assert.equal(gh.canaryPercent, 75);
});

test('fine-grained build stamps parse dates, tags, checksums, and manifests cleanly', () => {
  const stamp = '20261222.2355-a43c906';
  const devStamp = 'dev-20261222.2355-a43c906';
  const semverDevStamp = '0.1.0-dev.261223.01';
  assert.equal(formatPublishedDate(stamp, null), '2026-12-22');
  assert.equal(formatPublishedDate(devStamp, null), '2026-12-22');
  assert.equal(formatPublishedDate(semverDevStamp, null), '2026-12-23');
  assert.equal(formatPublishedDate('20261222', null), '2026-12-22');
  assert.equal(
    extractReleaseTagFromLocation(
      `https://github.com/ArsvineZhu/MaaSilverPalace/releases/tag/${semverDevStamp}`,
    ),
    semverDevStamp,
  );
  assert.equal(
    extractReleaseTagFromLocation(
      `https://github.com/ArsvineZhu/MaaSilverPalace/releases/tag/${stamp}`,
    ),
    stamp,
  );
  const sha = '9a211bea2728106a444425d2f353b4ed6d23834a344356b6ee672f5a6fb49ca0';
  const onlineName = `MaaSilverPalace-win-x86_64-${stamp}-online.zip`;
  assert.deepEqual(parseChecksumsText(`${sha}  ${onlineName}\n`), {
    filename: onlineName,
    sha256: sha,
  });
  const manifest = buildManifest(
    {
      tag: stamp,
      version: stamp,
      filename: onlineName,
      size_bytes: 32063653,
      sha256: sha,
      published_at: formatPublishedDate(stamp, null),
      channel: 'experimental',
    },
    'r2',
    0,
  );
  assert.equal(manifest.version, stamp);
  assert.equal(manifest.downloadUrl, `https://dl.arsvine.com/maasp/${onlineName}`);
  assert.equal(manifest.publishedAt, '2026-12-22');
});
