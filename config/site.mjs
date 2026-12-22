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
    version: '20261223.0022-e752432',
    filename: 'MaaSilverPalace-win-x86_64-20261223.0022-e752432-online.zip',
    sizeBytes: 32234633,
    sha256: '2ee982f0cf90d40adbae6b3c89c2c79fdc87f139a71d968dc4f0256e98698d69',
    downloadUrl: `${githubRepoUrl}/releases/download/20261223.0022-e752432/MaaSilverPalace-win-x86_64-20261223.0022-e752432-online.zip`,
    checksumsUrl: `${githubRepoUrl}/releases/download/20261223.0022-e752432/SHA256SUMS.txt`,
    publishedAt: '2026-12-23',
    channel: 'experimental',
  }),
});
