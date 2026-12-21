import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { site } from '../config/site.mjs';

const GRADIENT_PATTERN =
  /\b(?:linear|radial|conic|repeating-linear|repeating-radial)-gradient\s*\(/i;

function detectPlatform(userAgent, uaDataPlatform = '') {
  const ua = userAgent || '';
  const platform = uaDataPlatform || '';
  const isMobile = /android|iphone|ipad|ipod|mobile|windows phone|iemobile|wpdesktop/i.test(ua);
  if (isMobile) return 'other';
  if (platform) return /^win/i.test(platform) ? 'windows' : 'other';
  if (/windows nt|win64|win32|wow64/i.test(ua)) return 'windows';
  return 'other';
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

test('source CSS and built CSS contain zero gradients', () => {
  const srcCss = readFileSync(join(process.cwd(), 'src', 'styles.css'), 'utf8');
  assert.equal(GRADIENT_PATTERN.test(srcCss), false, 'src/styles.css must not use gradients');

  const assetsDir = join(process.cwd(), 'dist', 'assets');
  for (const name of readdirSync(assetsDir)) {
    if (!name.endsWith('.css')) continue;
    const built = readFileSync(join(assetsDir, name), 'utf8');
    assert.equal(GRADIENT_PATTERN.test(built), false, `${name} must not use gradients`);
  }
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
  assert.equal(site.characterModelUrl, '/models/ashley.glb');
  assert.equal(site.characterModelCdnUrl, 'https://cdn.arsvine.com/media/maasp/ashley.glb');
});
