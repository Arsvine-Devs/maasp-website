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
    version: '0.1.0-dev.261223.01',
    filename: 'MaaSilverPalace-win-x86_64-0.1.0-dev.261223.01-online.zip',
    sizeBytes: 5433184,
    sha256: 'd8f851df6550717eb0c9c9d5159cfca4030b9877a9774f896b5e9c4f929eed84',
    downloadUrl: `${githubRepoUrl}/releases/download/0.1.0-dev.261223.01/MaaSilverPalace-win-x86_64-0.1.0-dev.261223.01-online.zip`,
    checksumsUrl: `${githubRepoUrl}/releases/download/0.1.0-dev.261223.01/SHA256SUMS.txt`,
    publishedAt: '2026-12-23',
    channel: 'experimental',
  }),
});
