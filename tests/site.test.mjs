import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { site } from '../config/site.mjs';
import { detectPlatform, formatBytes, shortSha } from '../src/lib/platform.ts';
import { parseReleaseManifest, resolveDownloadHref } from '../src/lib/release.ts';
import { SCENE_DEFS, getSceneDef } from '../src/lib/scenes.ts';
import { parseRigSelection } from '../src/scene/rigManifest.ts';

const CAS_URL_PATTERN = /^https:\/\/cdn\.arsvine\.com\/cas\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/;
const ASHLEY_NORMAL_CAS =
  'https://cdn.arsvine.com/cas/09115c7cf7d82301f1cf7d5ffa18dcab568bb46bb75e18f5572ad828b5de2fac.glb';
const GRADIENT_PATTERN =
  /\b(?:linear|radial|conic|repeating-linear|repeating-radial)-gradient\s*\(/i;

function collectCssFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCssFiles(fullPath));
    } else if (entry.name.endsWith('.css')) {
      results.push(fullPath);
    }
  }
  return results;
}

test('detectPlatform allows only desktop Windows to show download button', () => {
  assert.equal(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/145.0'), 'windows');
  assert.equal(detectPlatform('Mozilla/5.0 (X11; Linux x86_64)', 'Windows'), 'windows');
  assert.equal(
    detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 15_2) AppleWebKit/605.1.15'),
    'other',
  );
  assert.equal(detectPlatform('Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0'), 'other');
  assert.equal(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)'), 'other');
  assert.equal(detectPlatform('Mozilla/5.0 (Linux; Android 16; Pixel 10) Mobile'), 'other');
  assert.equal(detectPlatform('Mozilla/5.0 (iPad; CPU OS 19_0 like Mac OS X)'), 'other');
  assert.equal(detectPlatform('Mozilla/5.0 (Windows Phone 10.0; Android 6.0)'), 'other');
  assert.equal(detectPlatform(''), 'other');
});

test('formatBytes, shortSha, parseReleaseManifest, and SCENE_DEFS enforce invariants', () => {
  assert.equal(formatBytes(0), '—');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(shortSha('short'), 'short');
  assert.equal(shortSha('0123456789abcdeffedcba9876543210'), '0123456789ab…76543210');

  const valid = parseReleaseManifest({
    version: 'v1.2.3',
    filename: 'MaaSilverPalace-win-x64.zip',
    sizeBytes: 1024,
    sha256: 'A'.repeat(64),
    downloadUrl: `${site.releaseBaseUrl}/v1.2.3/MaaSilverPalace-win-x64.zip`,
    checksumsUrl: `${site.githubRepoUrl}/releases/download/v1.2.3/SHA256SUMS.txt`,
  });
  assert.ok(valid);
  assert.equal(valid.sha256, 'a'.repeat(64));
  assert.equal(valid.channel, 'experimental');
  assert.equal(
    parseReleaseManifest({
      version: 'v1.2.3',
      filename: 'bad.exe',
      sizeBytes: 1024,
      sha256: 'a'.repeat(64),
      downloadUrl: `${site.releaseBaseUrl}/v1.2.3/bad.exe`,
      checksumsUrl: `${site.releaseBaseUrl}/v1.2.3/SHA256SUMS.txt`,
    }),
    null,
  );
  assert.equal(
    parseReleaseManifest({
      version: 'v1.2.3',
      filename: 'ok.zip',
      sizeBytes: 1024,
      sha256: 'a'.repeat(64),
      downloadUrl: 'https://evil.example/ok.zip',
      checksumsUrl: `${site.releaseBaseUrl}/v1.2.3/SHA256SUMS.txt`,
    }),
    null,
  );

  assert.equal(SCENE_DEFS.length, 4);
  assert.deepEqual(
    SCENE_DEFS.map((s) => s.id),
    ['hero', 'modules', 'interface', 'download'],
  );
  assert.equal(getSceneDef(-1).id, 'hero');
  assert.equal(getSceneDef(99).id, 'download');
  assert.equal(getSceneDef(2).isOpaque, true);
  assert.deepEqual(
    SCENE_DEFS.filter((s) => s.isOpaque).map((s) => s.id),
    ['interface'],
  );

  const manifest = {
    modelUrl: '/models/ashley.glb',
    liteModelUrl: '/models/ashley-lite.glb',
    emberModelUrl: '/models/ashley-ember.glb',
    emberLiteModelUrl: '/models/ashley-ember-lite.glb',
    emberProbability: 0.25,
    placeholders: {
      normal: { hero: '/models/p-n-h.webp', modules: '/models/p-n-m.webp' },
      ember: { hero: '/models/p-e-h.webp', download: '/models/p-e-d.webp' },
    },
  };
  assert.equal(parseRigSelection(manifest, false, undefined, () => 0.1).form, 'ember');
  assert.equal(
    parseRigSelection(manifest, true, undefined, () => 0.1).modelUrl,
    '/models/ashley-ember-lite.glb',
  );
  assert.equal(parseRigSelection(manifest, false, undefined, () => 0.9).form, 'normal');
  assert.equal(
    parseRigSelection(manifest, true, 'normal', () => 0.0).modelUrl,
    '/models/ashley-lite.glb',
  );
  assert.deepEqual(parseRigSelection(manifest, false, 'ember').placeholders.ember, {
    hero: '/models/p-e-h.webp',
    modules: undefined,
    download: '/models/p-e-d.webp',
  });
});

test('all source CSS and built CSS contain zero gradients', () => {
  const srcCssFiles = collectCssFiles(join(process.cwd(), 'src'));
  assert.ok(srcCssFiles.length >= 4, 'expected modular CSS files under src/');
  for (const file of srcCssFiles) {
    const css = readFileSync(file, 'utf8');
    assert.equal(GRADIENT_PATTERN.test(css), false, `${file} must not use gradients`);
  }

  const assetsDir = join(process.cwd(), 'dist', 'assets');
  if (existsSync(assetsDir)) {
    for (const name of readdirSync(assetsDir)) {
      if (!name.endsWith('.css')) continue;
      const built = readFileSync(join(assetsDir, name), 'utf8');
      assert.equal(GRADIENT_PATTERN.test(built), false, `${name} must not use gradients`);
    }
  }
});

test('upstream app license copy uses AGPL-3.0 with zero MITNC references', () => {
  const i18n = readFileSync(join(process.cwd(), 'src', 'i18n.ts'), 'utf8');
  assert.ok(i18n.includes('AGPL-3.0'));
  assert.equal(i18n.includes('MITNC'), false, 'src/i18n.ts must not mention MITNC');

  const html = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');
  assert.ok(html.includes('AGPL-3.0'));
  assert.equal(html.includes('MITNC'), false, 'dist/index.html must not mention MITNC');
});

test('prerendered dist/index.html stays safe for non-Windows SSR and uses unified CDN', () => {
  const html = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');
  assert.equal(html.includes('<!--maasp-app-->'), false);
  assert.ok(html.includes('https://cdn.arsvine.com'));
  assert.ok(html.includes('https://maasp.arsvine.com/'));
  assert.ok(html.includes('https://github.com/ArsvineZhu/MaaSilverPalace'));
  assert.equal(
    html.includes('data-testid="windows-download-btn"'),
    false,
    'SSR markup must default to non-Windows with no download button',
  );
  assert.equal(site.cdnOrigin, 'https://cdn.arsvine.com');
  assert.equal(site.releaseManifestUrl, 'https://dl.arsvine.com/maasp/latest.json');
  assert.equal(
    site.fallbackRelease.downloadUrl.startsWith(`${site.githubRepoUrl}/releases/download/`),
    true,
  );
  assert.equal(
    site.fallbackRelease.checksumsUrl.startsWith(`${site.githubRepoUrl}/releases/download/`),
    true,
  );
  assert.equal(site.characterModelUrl, ASHLEY_NORMAL_CAS);
  assert.equal(site.characterModelCdnUrl, ASHLEY_NORMAL_CAS);
});

test('parseReleaseManifest accepts /maasp/files/<tag>/<file> R2 paths, GitHub fallback, dual channels, and route field', () => {
  const r2 = parseReleaseManifest({
    version: '0.2.0-nightly.20261226.0001',
    filename: 'MaaSilverPalace-win-x86_64-0.2.0-nightly.20261226.0001-online.zip',
    sizeBytes: 6100000,
    sha256: 'a'.repeat(64),
    downloadUrl:
      'https://dl.arsvine.com/maasp/files/0.2.0-nightly.20261226.0001/MaaSilverPalace-win-x86_64-0.2.0-nightly.20261226.0001-online.zip',
    checksumsUrl: 'https://dl.arsvine.com/maasp/SHA256SUMS.txt',
    publishedAt: '2026-12-26',
    channel: 'nightly',
    route: 'r2',
  });
  assert.ok(r2);
  assert.equal(r2.route, 'r2');
  assert.equal(r2.channel, 'nightly');
  assert.equal(resolveDownloadHref(r2), r2.downloadUrl);
  assert.equal(resolveDownloadHref(r2, { useGate: true }), `/_a/dl/maasp/${r2.filename}`);

  const edgeone = parseReleaseManifest({
    version: '0.2.0',
    filename: 'MaaSilverPalace-win-x86_64-0.2.0-online.zip',
    sizeBytes: 6120000,
    sha256: 'd'.repeat(64),
    downloadUrl:
      'https://dl.arsvine.com/maasp/files/0.2.0/MaaSilverPalace-win-x86_64-0.2.0-online.zip',
    checksumsUrl: 'https://dl.arsvine.com/maasp/SHA256SUMS.txt',
    publishedAt: '2026-12-26',
    channel: 'stable',
    route: 'edgeone-r2',
  });
  assert.ok(edgeone);
  assert.equal(edgeone.route, 'edgeone-r2');
  assert.equal(edgeone.channel, 'stable');
  assert.equal(resolveDownloadHref(edgeone), edgeone.downloadUrl);
  assert.equal(resolveDownloadHref(edgeone, { useGate: true }), `/_a/dl/maasp/${edgeone.filename}`);

  const github = parseReleaseManifest({
    version: '0.1.0',
    filename: 'MaaSilverPalace-win-x86_64-0.1.0-online.zip',
    sizeBytes: 6045759,
    sha256: 'b'.repeat(64),
    downloadUrl:
      'https://github.com/ArsvineZhu/MaaSilverPalace/releases/download/0.1.0/MaaSilverPalace-win-x86_64-0.1.0-online.zip',
    checksumsUrl:
      'https://github.com/ArsvineZhu/MaaSilverPalace/releases/download/0.1.0/SHA256SUMS.txt',
    publishedAt: '2026-12-25',
    channel: 'stable',
    route: 'github',
  });
  assert.ok(github);
  assert.equal(github.route, 'github');
  assert.equal(github.channel, 'stable');
  assert.equal(resolveDownloadHref(github), github.downloadUrl);
  assert.equal(resolveDownloadHref(github, { useGate: true }), `/_a/dl/maasp/${github.filename}`);

  assert.equal(
    parseReleaseManifest({
      version: '0.1.0',
      filename: 'MaaSilverPalace-win-x86_64-0.1.0-online.zip',
      sizeBytes: 6045759,
      sha256: 'c'.repeat(64),
      downloadUrl: `${site.releaseBaseUrl}/files/0.1.0/MaaSilverPalace-win-x86_64-0.1.0-online.zip`,
      checksumsUrl: `${site.releaseBaseUrl}/SHA256SUMS.txt`,
      route: 'invalid-route',
    }),
    null,
  );
});

test('pluginized site removes worker/ and renders /_a/theme.css and /_a/mark.svg surface in SSR HTML', () => {
  assert.equal(existsSync(join(process.cwd(), 'worker')), false);
  assert.equal(existsSync(join(process.cwd(), 'tests', 'worker.test.mjs')), false);
  assert.equal(existsSync(join(process.cwd(), 'scripts', 'sync-r2-release.mjs')), false);
  assert.equal(existsSync(join(process.cwd(), 'scripts', 'build-site.mjs')), false);
  assert.equal(existsSync(join(process.cwd(), 'scripts', 'ashley', '__pycache__')), false);
  const html = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');
  assert.ok(html.includes('href="/_a/theme.css"'));
  assert.ok(html.includes('src="/_a/mark.svg"'));
});

test('CAS media deduplication removes heavy local fonts/rigs and serves them from cdn.arsvine.com/cas', () => {
  assert.equal(existsSync(join(process.cwd(), 'public', 'fonts')), false);
  for (const model of [
    'ashley.glb',
    'ashley-lite.glb',
    'ashley-ember.glb',
    'ashley-ember-lite.glb',
  ]) {
    assert.equal(
      existsSync(join(process.cwd(), 'public', 'models', model)),
      false,
      `public/models/${model} must be migrated to global CAS`,
    );
  }

  const statusJson = JSON.parse(
    readFileSync(join(process.cwd(), 'public', 'models', 'status.json'), 'utf8'),
  );
  for (const key of ['modelUrl', 'liteModelUrl', 'emberModelUrl', 'emberLiteModelUrl']) {
    assert.match(statusJson[key], CAS_URL_PATTERN, `status.json ${key} must be a CAS URL`);
    assert.ok(statusJson[key].endsWith('.glb'), `status.json ${key} must end with .glb`);
  }
  assert.match(parseRigSelection(statusJson, false, 'normal').modelUrl ?? '', CAS_URL_PATTERN);
  assert.match(parseRigSelection(statusJson, true, 'ember').modelUrl ?? '', CAS_URL_PATTERN);

  assert.ok(site.rigModels && typeof site.rigModels === 'object');
  for (const url of Object.values(site.rigModels)) {
    assert.match(url, CAS_URL_PATTERN);
    assert.ok(url.endsWith('.glb'));
  }
  assert.ok(site.fonts && typeof site.fonts === 'object');
  for (const url of Object.values(site.fonts)) {
    assert.match(url, CAS_URL_PATTERN);
  }

  const tokensCss = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');
  assert.equal(tokensCss.includes('/fonts/'), false, 'tokens.css must not reference /fonts/');
  const fontUrls = [...tokensCss.matchAll(/url\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  assert.equal(fontUrls.length, 5, 'expected 5 @font-face CAS URLs in tokens.css');
  for (const url of fontUrls) {
    assert.match(url, CAS_URL_PATTERN, `font url must be a CAS URL: ${url}`);
  }

  const indexHtml = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('/fonts/'), false, 'index.html must not preload local /fonts/');
  assert.ok(
    indexHtml.includes(
      'https://cdn.arsvine.com/cas/7c25be4d78155523080ab85b10277150657ff7dabbcad7037bdd536c9b6d0d08.otf',
    ),
    'index.html must preload Nimbus Sans Regular from CAS',
  );

  const builtCssDir = join(process.cwd(), 'dist', 'assets');
  if (existsSync(builtCssDir)) {
    for (const name of readdirSync(builtCssDir)) {
      if (!name.endsWith('.css')) continue;
      const css = readFileSync(join(builtCssDir, name), 'utf8');
      assert.equal(css.includes('/fonts/'), false, `${name} must not reference /fonts/`);
    }
  }
});

test('SEO metadata, JSON-LD, robots.txt, and sitemap stay indexable for the public home page', () => {
  for (const file of ['index.html', join('dist', 'index.html')]) {
    const html = readFileSync(join(process.cwd(), file), 'utf8');
    assert.ok(html.includes('<link rel="canonical" href="https://maasp.arsvine.com/" />'), file);
    assert.ok(html.includes('<meta name="robots" content="index, follow" />'), file);
    assert.ok(
      html.includes('property="og:image" content="https://maasp.arsvine.com/preview/gui-zh.png"'),
      file,
    );
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), file);
    assert.ok(html.includes('"@type": "SoftwareApplication"'), file);
  }

  for (const file of [join('public', 'robots.txt'), join('dist', 'robots.txt')]) {
    const robots = readFileSync(join(process.cwd(), file), 'utf8');
    assert.match(robots, /User-agent: \*/);
    assert.match(robots, /Allow: \//);
    assert.match(robots, /Disallow: \/_a\//);
    assert.match(robots, /Sitemap: https:\/\/maasp\.arsvine\.com\/sitemap\.xml/);
  }

  for (const file of [join('public', 'sitemap.xml'), join('dist', 'sitemap.xml')]) {
    const sitemap = readFileSync(join(process.cwd(), file), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/maasp\.arsvine\.com\/<\/loc>/);
  }
});

test('download copy and release pattern target the Windows Setup installer', () => {
  for (const file of ['src/i18n.ts', 'index.html', 'README.md']) {
    const text = readFileSync(join(process.cwd(), file), 'utf8');
    assert.equal(
      text.includes('便携版'),
      false,
      `${file} must not advertise legacy portable build`,
    );
  }
  const i18n = readFileSync(join(process.cwd(), 'src', 'i18n.ts'), 'utf8');
  assert.ok(i18n.includes('下载 Windows 安装版'));
  assert.ok(i18n.includes('MaaSilverPalace-Setup.exe'));
  const siteYaml = readFileSync(join(process.cwd(), 'site.yaml'), 'utf8');
  assert.ok(siteYaml.includes("assetPattern: '^MaaSilverPalace-Setup-win-x86_64-"));
  assert.match(site.fallbackRelease.filename, /^MaaSilverPalace-Setup-win-x86_64-.*\.zip$/);
  const builtHtml = join(process.cwd(), 'dist', 'index.html');
  if (existsSync(builtHtml)) {
    assert.equal(readFileSync(builtHtml, 'utf8').includes('便携版'), false);
  }
});

test('PrimaryAction activates the /_a/dl/maasp/<filename> download gate', () => {
  const primaryActionSource = readFileSync(
    join(process.cwd(), 'src', 'components', 'PrimaryAction.tsx'),
    'utf8',
  );
  assert.match(
    primaryActionSource,
    /resolveDownloadHref\s*\(\s*release\s*,\s*\{\s*useGate:\s*true\s*\}\s*\)/,
    'PrimaryAction must call resolveDownloadHref(release, { useGate: true })',
  );
  assert.equal(
    resolveDownloadHref(site.fallbackRelease, { useGate: true }),
    `/_a/dl/maasp/${site.fallbackRelease.filename}`,
  );
});
