import { casUrl, fontsCatalogUrl } from '@arsvine/sdk/media';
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

const rigModels = Object.freeze({
  normal: casUrl('09115c7cf7d82301f1cf7d5ffa18dcab568bb46bb75e18f5572ad828b5de2fac', 'glb'),
  lite: casUrl('02dd9bdf4bc38777033354254636ee4130a53ba2ffb01635b30f76e7ec4a0e42', 'glb'),
  ember: casUrl('c80569d3ed5f6666447a4783fea9a7a6c8775b9ed05dca31afea9a5c1a012edb', 'glb'),
  emberLite: casUrl('de4f8264b193e8d09eeb027980ad8c3f2b3d0ea9ad6548ee7ad8f998e760a8c3', 'glb'),
});

const fonts = Object.freeze({
  nimbusSansRegular: casUrl(
    '7c25be4d78155523080ab85b10277150657ff7dabbcad7037bdd536c9b6d0d08',
    'otf',
  ),
  nimbusSansBold: casUrl('7f33328e6b4d4cd21b45fa625791928c9407dc702db6780e56b09ca9a3ecaa67', 'otf'),
  nimbusMonoRegular: casUrl(
    '4f225ca8e13acb16f733ce741693105e527d5f7a5443901b9ecc190fca4e149b',
    'otf',
  ),
  puhuitiRegular: casUrl(
    'de4cc1c968847c385142b085857176da0570a6f8a43ed2db1aeb76d8c5187a6d',
    'woff2',
  ),
  puhuitiMedium: casUrl(
    '4c4e3936654bcf897add39de95253b6479361185031d09e8a4cc4745a02c2141',
    'woff2',
  ),
});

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
  fontsCatalogUrl: fontsCatalogUrl(),
  fonts,
  rigModels,
  githubRepoUrl,
  githubReleasesUrl: `${githubRepoUrl}/releases/latest`,
  githubIssuesUrl: `${githubRepoUrl}/issues/new/choose`,
  mirrorChyanZhUrl: 'https://mirrorchyan.com/zh/projects?rid=MaaSilverPalace',
  mirrorChyanEnUrl: 'https://mirrorchyan.com/en/projects?rid=MaaSilverPalace',
  licenseUrl: `${githubRepoUrl}/blob/main/LICENSE`,
  characterModelUrl: rigModels.normal,
  characterModelCdnUrl: rigModels.normal,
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
