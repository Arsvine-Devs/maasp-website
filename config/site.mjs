import { serviceOrigins, siteConfig } from '@arsvine/site-config';

const cdnOrigin = siteConfig.media.origin;
const mediaBaseUrl = `${cdnOrigin}/media/maasp`;

export const site = Object.freeze({
  id: 'maasp',
  name: 'MaaSilverPalace',
  origin: 'https://maasp.arsvine.com',
  cdnOrigin,
  mediaBaseUrl,
  releaseManifestUrl: `${mediaBaseUrl}/latest.json`,
  realmOrigin: serviceOrigins.realm,
  rippleOrigin: serviceOrigins.ripple,
  fontCriticalCssUrl: `${cdnOrigin}/media/shared/fonts/realm-fonts-critical.570a4ecb7a9d.css`,
  fontExtendedCssUrl: `${cdnOrigin}/media/shared/fonts/realm-fonts-extended.0461ba9d448a.css`,
  githubRepoUrl: 'https://github.com/ArsvineZhu/MaaSilverPalace',
  githubReleasesUrl: 'https://github.com/ArsvineZhu/MaaSilverPalace/releases/latest',
  githubIssuesUrl: 'https://github.com/ArsvineZhu/MaaSilverPalace/issues/new/choose',
  licenseUrl: 'https://github.com/ArsvineZhu/MaaSilverPalace/blob/main/LICENSE',
  fallbackRelease: Object.freeze({
    version: '20261221',
    filename: 'MaaSilverPalace-win-x86_64-20261221.zip',
    sizeBytes: 171488792,
    sha256: 'a6d1d7c153a429d13c3682f03d024cf800ffbead863a92f2d9d8558bb65d85b4',
    downloadUrl: `${mediaBaseUrl}/MaaSilverPalace-win-x86_64-20261221.zip`,
    checksumsUrl: `${mediaBaseUrl}/SHA256SUMS.txt`,
    publishedAt: '2026-12-21',
    channel: 'experimental',
  }),
});
