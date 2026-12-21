import type * as THREE from 'three';

export type QualityTier = 'high' | 'medium' | 'low';

export interface DeviceQualityProfile {
  readonly tier: QualityTier;
  readonly preferLiteModel: boolean;
  readonly maxDpr: number;
  readonly targetSamples: number;
  readonly dustCount: number;
  readonly trailCount: number;
  readonly enableDepthSweep: boolean;
  readonly rendererLabel: string;
}

const SOFTWARE_RENDERER_RE = /SwiftShader|llvmpipe|Software|Basic Render Driver/i;
const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile/i;
const HIGH_GPU_RE =
  /NVIDIA|RTX|GTX|GeForce|Radeon RX|AMD Radeon\(TM\) Pro|Arc A\d|Apple M[2-9]|Apple M1 (Pro|Max|Ultra)/i;

export function detectDeviceTier(renderer: THREE.WebGLRenderer): DeviceQualityProfile {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererLabel = dbg
    ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? 'unknown')
    : 'unknown';

  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const narrow = Math.min(window.innerWidth, window.innerHeight) < 768;
  const mobileUa = MOBILE_UA_RE.test(navigator.userAgent);

  if (
    SOFTWARE_RENDERER_RE.test(rendererLabel) ||
    mobileUa ||
    (coarse && narrow) ||
    (cores <= 4 && mem <= 4)
  ) {
    return {
      tier: 'low',
      preferLiteModel: true,
      maxDpr: 1.0,
      targetSamples: 0,
      dustCount: 64,
      trailCount: 4,
      enableDepthSweep: false,
      rendererLabel,
    };
  }

  if (HIGH_GPU_RE.test(rendererLabel) && !coarse && !mobileUa) {
    return {
      tier: 'high',
      preferLiteModel: false,
      maxDpr: 1.5,
      targetSamples: 4,
      dustCount: 160,
      trailCount: 8,
      enableDepthSweep: true,
      rendererLabel,
    };
  }

  return {
    tier: 'medium',
    preferLiteModel: false,
    maxDpr: 1.25,
    targetSamples: 2,
    dustCount: 120,
    trailCount: 8,
    enableDepthSweep: true,
    rendererLabel,
  };
}
