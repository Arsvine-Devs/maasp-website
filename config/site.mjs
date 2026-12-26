import { releaseManifestUrl } from '@arsvine/sdk/releases';
import { coreOrigins, siteOrigin } from '@arsvine/sdk/topology';

function resolveSiteOrigin(id, fallback) {
  try {
    return siteOrigin(id);
  } catch {
    return fallback;
  }
}

const cdnOrigin = coreOrigins.cdn;
const releaseOrigin = coreOrigins.dl;
const releaseBaseUrl = `${releaseOrigin}/maasp`;
const githubRepoUrl = 'https://github.com/ArsvineZhu/MaaSilverPalace';

export const site = Object.freeze({
  id: 'maasp',
  name: 'MaaSilverPalace',
  origin: resolveSiteOrigin('maasp', 'https://maasp.arsvine.com'),
  cdnOrigin,
  releaseOrigin,
  releaseBaseUrl,
  releaseManifestUrl: releaseManifestUrl('maasp'),
  realmOrigin: resolveSiteOrigin('realm', 'https://arsvine.com'),
  rippleOrigin: resolveSiteOrigin('ripple', 'https://ripple.arsvine.com'),
  fontCriticalCssUrl: `${cdnOrigin}/media/shared/fonts/realm-fonts-critical.570a4ecb7a9d.css`,
  fontExtendedCssUrl: `${cdnOrigin}/media/shared/fonts/realm-fonts-extended.0461ba9d448a.css`,
  githubRepoUrl,
  githubReleasesUrl: `${githubRepoUrl}/releases/latest`,
  githubIssuesUrl: `${githubRepoUrl}/issues/new/choose`,
  mirrorChyanZhUrl: 'https://mirrorchyan.com/zh/projects?rid=MaaSilverPalace',
  mirrorChyanEnUrl: 'https://mirrorchyan.com/en/projects?rid=MaaSilverPalace',
  licenseUrl: `${githubRepoUrl}/blob/main/LICENSE`,
  characterModelUrl: '/models/ashley.glb',
  characterModelCdnUrl: `${cdnOrigin}/media/maasp/ashley.glb`,
  fallbackRelease: Object.freeze({
    version: '1.0.0',
    filename: 'MaaSilverPalace-win-x86_64-1.0.0-online.zip',
    sizeBytes: 6286017,
    sha256: '98b8b714cc708b44e5cd0336641068e4aa2b7b2b3e9dc82ad4ce1dcdad77ce76',
    downloadUrl: `${githubRepoUrl}/releases/download/1.0.0/MaaSilverPalace-win-x86_64-1.0.0-online.zip`,
    checksumsUrl: `${githubRepoUrl}/releases/download/1.0.0/SHA256SUMS.txt`,
    publishedAt: '2026-12-26',
    channel: 'stable',
    route: 'github',
  }),
});
