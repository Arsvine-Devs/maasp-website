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
    version: '0.1.0',
    filename: 'MaaSilverPalace-win-x86_64-0.1.0-online.zip',
    sizeBytes: 6045759,
    sha256: '1f94099dc5a263484f9c8123ee942e53c2709926e3d726fa49fa29b3a02d4eeb',
    downloadUrl: `${githubRepoUrl}/releases/download/0.1.0/MaaSilverPalace-win-x86_64-0.1.0-online.zip`,
    checksumsUrl: `${githubRepoUrl}/releases/download/0.1.0/SHA256SUMS.txt`,
    publishedAt: '2026-12-25',
    channel: 'stable',
    route: 'github',
  }),
});
