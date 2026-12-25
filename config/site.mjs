import { serviceOrigins, siteConfig } from '@arsvine/site-config';

const cdnOrigin = siteConfig.media.origin;
const releaseOrigin = 'https://dl.arsvine.com';
const releaseBaseUrl = `${releaseOrigin}/maasp`;
const githubRepoUrl = 'https://github.com/ArsvineZhu/MaaSilverPalace';

export const site = Object.freeze({
  id: 'maasp',
  name: 'MaaSilverPalace',
  origin: 'https://maasp.arsvine.com',
  cdnOrigin,
  releaseOrigin,
  releaseBaseUrl,
  releaseManifestUrl: `${releaseBaseUrl}/latest.json`,
  realmOrigin: serviceOrigins.realm,
  rippleOrigin: serviceOrigins.ripple,
  fontCriticalCssUrl: `${cdnOrigin}/media/shared/fonts/realm-fonts-critical.570a4ecb7a9d.css`,
  fontExtendedCssUrl: `${cdnOrigin}/media/shared/fonts/realm-fonts-extended.0461ba9d448a.css`,
  githubRepoUrl,
  githubReleasesUrl: `${githubRepoUrl}/releases/latest`,
  githubIssuesUrl: `${githubRepoUrl}/issues/new/choose`,
  licenseUrl: `${githubRepoUrl}/blob/main/LICENSE`,
  characterModelUrl: '/models/ashley.glb',
  characterModelCdnUrl: `${cdnOrigin}/media/maasp/ashley.glb`,
  fallbackRelease: Object.freeze({
    version: '0.1.0',
    filename: 'MaaSilverPalace-win-x86_64-0.1.0-online.zip',
    sizeBytes: 6045759,
    sha256: '1f94099dc5a263484f9c8123ee942e53c2709926e3d726fa49fa29b3a02d4eeb',
    downloadUrl: `${githubRepoUrl}/releases/download/0.1.0/MaaSilverPalace-win-x86_64-0.1.0-online.zip`,
    checksumsUrl: `${githubRepoUrl}/releases/download/0.1.0/SHA256SUMS.txt`,
    publishedAt: '2026-12-25',
    channel: 'stable',
  }),
});
