import type { ReleaseRoute } from '@arsvine/sdk/releases';

export interface ReleaseMetadata {
  readonly version: string;
  readonly filename: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly downloadUrl: string;
  readonly checksumsUrl: string;
  readonly publishedAt: string;
  readonly channel: string;
  readonly route?: ReleaseRoute;
  readonly canaryPercent?: number;
}

export declare const site: {
  readonly id: 'maasp';
  readonly name: 'MaaSilverPalace';
  readonly origin: string;
  readonly cdnOrigin: string;
  readonly releaseOrigin: string;
  readonly releaseBaseUrl: string;
  readonly releaseManifestUrl: string;
  readonly realmOrigin: string;
  readonly rippleOrigin: string;
  readonly fontsCatalogUrl: string;
  readonly fonts: Readonly<{
    nimbusSansRegular: string;
    nimbusSansBold: string;
    nimbusMonoRegular: string;
    puhuitiRegular: string;
    puhuitiMedium: string;
  }>;
  readonly rigModels: Readonly<{
    normal: string;
    lite: string;
    ember: string;
    emberLite: string;
  }>;
  readonly githubRepoUrl: string;
  readonly githubReleasesUrl: string;
  readonly githubIssuesUrl: string;
  readonly mirrorChyanZhUrl: string;
  readonly mirrorChyanEnUrl: string;
  readonly licenseUrl: string;
  readonly characterModelUrl: string;
  readonly characterModelCdnUrl: string;
  readonly fallbackRelease: ReleaseMetadata;
};
