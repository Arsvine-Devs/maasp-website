import * as THREE from 'three';

const TRAIL_CAPACITY = 8;
const NOISE_SIZE = 256;

export interface HalftonePipelineOptions {
  readonly targetSamples?: number;
  readonly enableDepthSweep?: boolean;
}

export interface HalftoneRenderParams {
  faceUv: THREE.Vector2;
  lineEndUv: THREE.Vector2;
  lineOpacity: number;
  lineProgress: number;
  isPortrait: boolean;
  hasModel: number;
  introReveal: number;
  transitionPulse: number;
  waveProgress: number;
  menuMix: number;
  emberMix: number;
  pointerUv: THREE.Vector2;
  pointerEnergy: number;
  mouseNdc: THREE.Vector2;
  trail: readonly THREE.Vector4[];
  depthNear: number;
  depthFar: number;
  time: number;
}

export interface HalftonePipeline {
  render: (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    params: HalftoneRenderParams,
    hideForDepthPass?: THREE.Object3D[],
  ) => void;
  setPlaceholderTexture: (tex: THREE.Texture | null, aspect?: number, focusX?: number) => void;
  setSize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
}

function hash2i(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 0xffffffff;
}

function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const n00 = hash2i(ix0, iy0, seed);
  const n10 = hash2i(ix1, iy0, seed);
  const n01 = hash2i(ix0, iy1, seed);
  const n11 = hash2i(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function createNoiseTexture(): THREE.DataTexture {
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  for (let y = 0; y < NOISE_SIZE; y++) {
    const v = y / NOISE_SIZE;
    for (let x = 0; x < NOISE_SIZE; x++) {
      const u = x / NOISE_SIZE;
      const idx = (y * NOISE_SIZE + x) * 4;

      const r = periodicValueNoise(u, v, 4, 11) * 0.65 + periodicValueNoise(u, v, 8, 29) * 0.35;
      const g = periodicValueNoise(u, v, 10, 47) * 0.6 + periodicValueNoise(u, v, 20, 71) * 0.4;
      const b = periodicValueNoise(u, v, 48, 97) * 0.55 + hash2i(x, y, 131) * 0.45;

      data[idx] = Math.round(Math.min(Math.max(r, 0), 1) * 255);
      data[idx + 1] = Math.round(Math.min(Math.max(g, 0), 1) * 255);
      data[idx + 2] = Math.round(Math.min(Math.max(b, 0), 1) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createZeroDepthTexture(): THREE.DataTexture {
  const data = new Uint8Array([0, 0, 0, 0]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// Ashima 4D Simplex Noise runs strictly on the 551-vertex post quad (zero fragment cost).
const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAspect;
  uniform vec2 uMouse;

  varying vec2 vUv;
  varying float vNoiseMask;

  vec4 mod289(vec4 x) {
    return x - floor(x * (1.0 / 289.0)) * 289.0;
  }

  float mod289(float x) {
    return x - floor(x * (1.0 / 289.0)) * 289.0;
  }

  vec4 permute(vec4 x) {
    return mod289(((x * 34.0) + 1.0) * x);
  }

  float permute(float x) {
    return mod289(((x * 34.0) + 1.0) * x);
  }

  vec4 taylorInvSqrt(vec4 r) {
    return 1.79284291400159 - 0.85373472095314 * r;
  }

  float taylorInvSqrt(float r) {
    return 1.79284291400159 - 0.85373472095314 * r;
  }

  vec4 grad4(float j, vec4 ip) {
    const vec4 ones = vec4(1.0, 1.0, 1.0, -1.0);
    vec4 p;
    vec4 s;
    p.xyz = floor(fract(vec3(j) * ip.xyz) * 7.0) * ip.z - 1.0;
    p.w = 1.5 - dot(abs(p.xyz), ones.xyz);
    s = vec4(lessThan(p, vec4(0.0)));
    p.xyz = p.xyz + (s.xyz * 2.0 - 1.0) * s.www;
    return p;
  }

  float snoise(vec4 v) {
    const vec4 C = vec4(
      0.138196601125011,
      0.276393202250021,
      0.414589803375032,
      -0.4472135954999579
    );

    vec4 i = floor(v + dot(v, vec4(0.309016994374947451)));
    vec4 x0 = v - i + dot(i, C.xxxx);

    vec4 i0;
    vec3 isX = step(x0.yzw, x0.xxx);
    vec3 isYZ = step(x0.zww, x0.yyz);
    i0.x = isX.x + isX.y + isX.z;
    i0.yzw = 1.0 - isX;
    i0.y += isYZ.x + isYZ.y;
    i0.zw += 1.0 - isYZ.xy;
    i0.z += isYZ.z;
    i0.w += 1.0 - isYZ.z;

    vec4 i3 = clamp(i0, 0.0, 1.0);
    vec4 i2 = clamp(i0 - 1.0, 0.0, 1.0);
    vec4 i1 = clamp(i0 - 2.0, 0.0, 1.0);

    vec4 x1 = x0 - i1 + C.xxxx;
    vec4 x2 = x0 - i2 + C.yyyy;
    vec4 x3 = x0 - i3 + C.zzzz;
    vec4 x4 = x0 + C.wwww;

    i = mod289(i);
    float j0 = permute(permute(permute(permute(i.w) + i.z) + i.y) + i.x);
    vec4 j1 = permute(
      permute(
        permute(
          permute(i.w + vec4(i1.w, i2.w, i3.w, 1.0)) +
          i.z + vec4(i1.z, i2.z, i3.z, 1.0)
        ) +
        i.y + vec4(i1.y, i2.y, i3.y, 1.0)
      ) +
      i.x + vec4(i1.x, i2.x, i3.x, 1.0)
    );

    vec4 ip = vec4(1.0 / 294.0, 1.0 / 49.0, 1.0 / 7.0, 0.0);

    vec4 p0 = grad4(j0, ip);
    vec4 p1 = grad4(j1.x, ip);
    vec4 p2 = grad4(j1.y, ip);
    vec4 p3 = grad4(j1.z, ip);
    vec4 p4 = grad4(j1.w, ip);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    p4 *= taylorInvSqrt(dot(p4, p4));

    vec3 m0 = max(0.6 - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), 0.0);
    vec2 m1 = max(0.6 - vec2(dot(x3, x3), dot(x4, x4)), 0.0);
    m0 = m0 * m0;
    m1 = m1 * m1;

    return 49.0 * (
      dot(m0 * m0, vec3(dot(p0, x0), dot(p1, x1), dot(p2, x2))) +
      dot(m1 * m1, vec2(dot(p3, x3), dot(p4, x4)))
    );
  }

  void main() {
    vUv = uv;
    vec2 pos = position.xy;
    gl_Position = vec4(pos, 0.0, 1.0);
    vNoiseMask = snoise(vec4(
      (pos.x - uMouse.x * 0.48) * uAspect * 1.28,
      (pos.y - uMouse.y * 0.48) * 1.28,
      0.0,
      uTime * 0.33
    )) * 0.5 + 0.5;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D tScene;
  uniform sampler2D tNormalDepth;
  uniform sampler2D tNoise;
  uniform sampler2D tPlaceholder;
  uniform float uHasPlaceholder;
  uniform float uPlaceholderAspect;
  uniform float uPlaceholderFocusX;
  uniform vec2 uResolution;
  uniform float uAspect;
  uniform vec2 uFaceUv;
  uniform vec2 uLineEnd;
  uniform float uLineOpacity;
  uniform float uLineProgress;
  uniform float uDpr;
  uniform float uIsPortrait;
  uniform float uExposure;
  uniform float uHasModel;
  uniform float uIntroReveal;
  uniform float uTransitionPulse;
  uniform float uWaveProgress;
  uniform float uMenuMix;
  uniform float uEmberMix;
  uniform vec2 uPointerUv;
  uniform float uPointerEnergy;
  uniform vec2 uMouse;
  uniform vec4 uTrail[8];
  uniform float uTime;

  varying vec2 vUv;
  varying float vNoiseMask;

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgb(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  vec3 toneMapSrgb(vec3 lin) {
    return linearToSrgb(acesFilm(max(lin, vec3(0.0)) * uExposure));
  }

  vec3 adjustSaturation(vec3 col, float satAmount) {
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    return max(mix(vec3(luma), col, satAmount), vec3(0.0));
  }

  float distToSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    return length(pa - ba * h);
  }

  // Exact Autopilot rounded-square knockout SDF shared by live character & placeholder.
  vec4 glyphKnockoutFromTex(
    sampler2D tex,
    vec2 uv,
    float cellsY,
    float applyToneMap,
    out float outCov
  ) {
    vec2 grid = vec2(cellsY * uAspect, cellsY);
    vec2 gUv = uv * grid;
    vec2 cell = floor(gUv);
    vec2 local = fract(gUv) - 0.5;
    vec2 centerUv = clamp((cell + 0.5) / grid, 0.0, 1.0);

    vec4 s = texture2D(tex, centerUv);
    vec3 col = applyToneMap > 0.5 ? toneMapSrgb(s.rgb) : s.rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));

    float glyph = clamp(floor(lum * 9.0 * 5.662), 0.0, 8.0);
    float shade = clamp(floor(lum * 9.0), 0.0, 8.0);
    float halfSide = 0.5 - 0.05 * glyph * (1.0 - 0.16) / 0.8;
    float radius = min(0.0925, max(halfSide, 0.0));
    vec2 q = abs(local) - halfSide + radius;
    float holeDist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    float pixel = cellsY / max(uResolution.y, 1.0);
    float coverage = glyph > 0.0 ? smoothstep(-0.5 * pixel, 0.5 * pixel, holeDist) : 0.0;
    outCov = coverage;

    vec3 glyphRgb = max((adjustSaturation(col, 1.14) - shade * 0.04) * 1.36, vec3(0.0)) * coverage;
    return vec4(glyphRgb, clamp(s.a, 0.0, 1.0));
  }

  vec4 glyphKnockout(vec2 uv, float cellsY, out float outCov) {
    return glyphKnockoutFromTex(tScene, uv, cellsY, 1.0, outCov);
  }

  void main() {
    vec3 bgBase = vec3(0.0431, 0.0431, 0.0510); // #0B0B0D
    vec3 haloColor = mix(
      vec3(0.0902, 0.1059, 0.1569), // #171B28 moonlit studio haze
      vec3(0.145, 0.072, 0.062), // warm ember halo
      uEmberMix
    );

    // Optional subtle depth parallax only during active transition sweeps (zero idle pass cost).
    vec2 uvParallax = vUv;
    float depthPx = 0.0;
    if (uTransitionPulse > 0.005) {
      vec2 sGridDepth = vec2(50.0 * uAspect, 50.0);
      vec2 sweepUv = clamp((floor(vUv * sGridDepth) + 0.5) / sGridDepth, 0.0, 1.0);
      depthPx = texture2D(tNormalDepth, sweepUv).a;
      uvParallax = clamp(
        vUv - uMouse * smoothstep(0.1, 0.95, depthPx) * 0.0045 * uTransitionPulse,
        0.0,
        1.0
      );
    }

    vec4 raw = texture2D(tScene, uvParallax);
    float alpha = clamp(raw.a, 0.0, 1.0);
    vec3 colorSrgb = toneMapSrgb(raw.rgb);
    float directLum = dot(colorSrgb, vec3(0.2126, 0.7152, 0.0722));

    // Aspect-corrected distance from projected face center.
    vec2 dFace = vUv - uFaceUv;
    dFace.x *= uAspect;
    float faceDist = length(dFace);

    // Obsidian atmospheric air + dual-layer drifting pre-baked tNoise mist (zero snoise).
    float halo = exp(-faceDist * faceDist * 2.1);
    float dyHaze = vUv.y - 0.56;
    float lowerHaze = exp(-dyHaze * dyHaze * 3.4) * exp(-dFace.x * dFace.x * 1.4);
    float mistA = texture2D(tNoise, vec2(vUv.x * 1.1 * uAspect, vUv.y * 1.1 + uTime * 0.018)).r;
    float mistB = texture2D(tNoise, vec2(vUv.x * 2.0 * uAspect - 0.3, vUv.y * 1.8 - uTime * 0.014)).g;
    float mistEdge = smoothstep(0.18, 0.94, length((vUv - 0.5) * vec2(uAspect * 0.85, 1.0)));
    float mistField = (mistA * 0.62 + mistB * 0.38) * mistEdge * 0.055;
    vec3 mistTint = mix(vec3(0.06, 0.08, 0.14), vec3(0.14, 0.06, 0.03), uEmberMix);
    vec3 bg = mix(bgBase, haloColor, clamp(halo * 0.92 + lowerHaze * 0.38, 0.0, 1.0));
    bg += mistTint * mistField * 2.4;

    // 8-point persistent cursor trail wake (one tNoise warp sample, zero snoise).
    float nWake = texture2D(tNoise, vUv * 2.8 + vec2(uTime * 0.03, -uTime * 0.02)).r;
    float wakeField = 0.0;
    float wakePeak = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 st = uTrail[i];
      if (st.z > 0.005 && st.w < 1.0) {
        vec2 dt = (vUv - st.xy) * vec2(uAspect, 1.0);
        float dSq = dot(dt, dt);
        float rad = mix(0.055, 0.145, st.w) * (0.72 + nWake * 0.56);
        float invRadSq = 1.0 / max(rad * rad * 0.48, 1e-4);
        float stamp = exp(-dSq * invRadSq) * st.z * (1.0 - st.w);
        float hot = exp(-dSq / (0.052 * 0.052)) * st.z * (1.0 - smoothstep(0.0, 0.42, st.w));
        wakeField = 1.0 - (1.0 - wakeField) * (1.0 - clamp(stamp, 0.0, 1.0));
        wakePeak = max(wakePeak, hot);
      }
    }

    float ptrGlow = 0.0;
    if (uPointerEnergy > 0.01) {
      vec2 dPtr = (vUv - uPointerUv) * vec2(uAspect, 1.0);
      ptrGlow = exp(-dot(dPtr, dPtr) * 18.0) * uPointerEnergy;
    }

    // Subtle scrolling 52.5-row architectural grid with hairline '+' intersections (no boxes).
    float archRows = 52.5;
    vec2 archGrid = vec2(archRows * uAspect, archRows);
    vec2 archUv = vec2(vUv.x, vUv.y - uTime * 0.005) * archGrid;
    vec2 archLocal = abs(fract(archUv) - 0.5);
    float crossArm =
      step(0.458, archLocal.x) * (1.0 - smoothstep(0.014, 0.05, archLocal.y)) +
      step(0.458, archLocal.y) * (1.0 - smoothstep(0.014, 0.05, archLocal.x));
    float archCross = clamp(crossArm, 0.0, 1.0);
    float gridHighlight = clamp(wakeField * 0.85 + ptrGlow * 0.65, 0.0, 1.0);
    float gridOpacity = mix(0.045, 0.38, gridHighlight);
    vec3 gridTint = mix(vec3(0.46, 0.58, 0.84), vec3(0.86, 0.56, 0.34), uEmberMix);
    vec3 composedBg = bg + gridTint * archCross * gridOpacity;

    // Preserve additive 3D dust pinpoints rendered with alpha = 0 without affecting MSAA edges.
    float openAir = 1.0 - smoothstep(0.0, 0.05, alpha);
    vec3 direct = mix(composedBg, colorSrgb, alpha) + colorSrgb * openAir;
    vec3 outCol = direct;
    float cellsY = mix(1.0 / (0.005 * mix(uAspect, 1.0 / uAspect, 0.5)), 128.0, uIsPortrait);

    if (uHasModel > 0.5 && alpha > 0.04) {
      float glyphCov = 0.0;
      vec4 glyphSample = glyphKnockout(uvParallax, cellsY, glyphCov);

      vec2 dEye = (vUv - uFaceUv) * vec2(uAspect, 1.0);
      dEye.x /= 0.92;
      float eyeClear = 1.0 - smoothstep(0.11, 0.22, length(dEye));
      float brightGuard = 1.0 - smoothstep(0.72, 0.94, directLum) * 0.45;
      float ambientNoiseMask = smoothstep(0.48, 0.67, vNoiseMask);

      float edgeZone = smoothstep(0.04, 0.68, alpha) * (1.0 - smoothstep(0.76, 0.99, alpha));
      float lowerDissolve = (1.0 - smoothstep(0.02, 0.22, vUv.y)) * alpha;
      float alphaRamp = smoothstep(0.04, 0.35, alpha);

      float glyphStrength = clamp(
        (ambientNoiseMask * 0.88 + wakeField * 1.15) * (1.0 - eyeClear) * brightGuard,
        0.0,
        0.96
      ) * alphaRamp;
      float dissolveStrength = clamp(
        max(glyphStrength, max(edgeZone * 0.72, lowerDissolve * 0.68) * (1.0 - eyeClear)),
        0.0,
        0.96
      );

      vec3 glyphPlate = mix(composedBg, glyphSample.rgb, glyphSample.a);
      outCol = mix(direct, glyphPlate, dissolveStrength);

      // Subtle mouse-brush optical glint along lit glyph edges.
      vec3 wakeTint = mix(vec3(0.55, 0.68, 0.92), vec3(0.96, 0.60, 0.30), uEmberMix);
      outCol += wakeTint * wakePeak * glyphCov * (1.0 - eyeClear) * alphaRamp * 0.34;
    }

    // Fine glyphKnockout baked-render placeholder cross-fading cleanly into live model.
    // Completely skipped once uIntroReveal >= 0.995 (zero steady-state overhead).
    if (uHasPlaceholder > 0.5 && (uHasModel < 0.5 || uIntroReveal < 0.995)) {
      float pAsp = max(uPlaceholderAspect, 0.01);
      float fitScaleX = uAspect / pAsp;
      float screenAnchorX = mix(uPlaceholderFocusX, 0.5, uIsPortrait);
      vec2 pUv = vec2(uPlaceholderFocusX + (vUv.x - screenAnchorX) * fitScaleX, vUv.y);
      float inBounds =
        step(0.0, pUv.x) * step(pUv.x, 1.0) * step(0.0, pUv.y) * step(pUv.y, 1.0);
      if (inBounds > 0.5) {
        float pCov = 0.0;
        vec4 pSample = glyphKnockoutFromTex(tPlaceholder, pUv, cellsY, 0.0, pCov);
        float pPulse = mix(0.9 + 0.1 * sin(uTime * 1.6 + vNoiseMask * 3.2), 1.0, uHasModel);
        vec3 pPlate = mix(composedBg + colorSrgb * openAir, pSample.rgb * pPulse, pSample.a);
        float pMix = uHasModel < 0.5 ? 1.0 : (1.0 - clamp(uIntroReveal, 0.0, 1.0));
        outCol = mix(outCol, pPlate, pMix * pSample.a);
      }
    }

    // Autopilot punched-hole chromatic 3D depth sweep during scene transitions & menu toggles.
    if (uTransitionPulse > 0.01) {
      float sweepVal = mix(1.22, -0.22, clamp(uWaveProgress, 0.0, 1.0));
      float depthWave = smoothstep(0.32, 0.0, distance(depthPx, sweepVal)) * step(0.10, depthPx) * uTransitionPulse;
      if (depthWave > 0.005) {
        vec2 nGrid = vec2(3.125 * uAspect, 3.125);
        float gNoise = texture2D(tNoise, floor(vUv * nGrid) / nGrid + uWaveProgress * 0.7).g;
        float noiseOffset = gNoise * gNoise * 1.5;

        vec2 uvR = uvParallax;
        vec2 uvG = clamp(uvParallax + vec2(0.0, 0.0045 * noiseOffset), 0.0, 1.0);
        vec2 uvB = clamp(uvParallax + vec2(0.0, 0.0090 * noiseOffset), 0.0, 1.0);

        vec2 sGrid = vec2(50.0 * uAspect, 50.0);
        float dotR = length(fract(uvR * sGrid) - 0.5) * 2.0;
        float dotG = length(fract(uvG * sGrid) - 0.5) * 2.0;
        float dotB = length(fract(uvB * sGrid) - 0.5) * 2.0;

        float lo = 1.5 - depthWave * 1.5;
        float hi = 2.5 - depthWave * 2.5;
        vec3 sweepMask = vec3(
          smoothstep(lo, hi, dotR),
          smoothstep(lo, hi, dotG),
          smoothstep(lo, hi, dotB)
        );

        vec3 rampLow = mix(vec3(0.604, 0.714, 0.961), vec3(0.957, 0.549, 0.337), uEmberMix);
        vec3 rampHigh = mix(vec3(0.918, 0.937, 0.973), vec3(0.98, 0.941, 0.902), uEmberMix);
        vec3 baseTint = mix(rampLow, rampHigh, smoothstep(0.18, 0.82, directLum));
        float maskMax = max(sweepMask.r, max(sweepMask.g, sweepMask.b));
        outCol = mix(
          outCol,
          baseTint * sweepMask,
          clamp(maskMax * smoothstep(0.05, 0.52, depthWave) * 0.95, 0.0, 0.95)
        );
      }
    }

    // Restrained menu dim & edge veil behind fullscreen menu overlay.
    if (uMenuMix > 0.01) {
      vec2 mCoord = (vUv - vec2(0.5)) * vec2(uAspect * 0.86, 1.06);
      float mEdge = smoothstep(0.24, 0.96, length(mCoord));
      outCol = mix(outCol, vec3(0.0431, 0.045, 0.062), clamp(uMenuMix * (0.48 + mEdge * 0.28), 0.0, 0.82));
    }

    // Lower bottom fade so Hero crossed cuffs remain crisp above the wordmark.
    float bottomFade = smoothstep(0.02, mix(0.24, 0.22, uIsPortrait), vUv.y);
    outCol = mix(bgBase, outCol, mix(0.10, 1.0, bottomFade));

    // Gentle outer cinema vignette.
    vec2 vEdge = (vUv - vec2(0.56, 0.56)) * vec2(uAspect * 0.6, 0.86);
    float vig = 1.0 - smoothstep(0.58, 1.18, length(vEdge));
    outCol = mix(bgBase, outCol, mix(0.66, 1.0, vig));

    // Single razor-sharp diagonal dotted sightline drawing cleanly from bottom-left to uLineEnd.
    float lineVis = uLineOpacity * (1.0 - uMenuMix * 0.85);
    if (lineVis > 0.005 && uLineProgress > 0.005) {
      vec2 pStart = vec2(0.05, 0.05);
      vec2 pAspect = vec2(vUv.x * uAspect, vUv.y);
      vec2 aAspect = vec2(pStart.x * uAspect, pStart.y);
      vec2 bAspect = vec2(uLineEnd.x * uAspect, uLineEnd.y);
      vec2 segVec = bAspect - aAspect;
      float fullLen = length(segVec);
      if (fullLen > 1e-4) {
        float dLine = distToSegment(pAspect, aAspect, bAspect);
        vec2 dir = segVec / fullLen;
        float along = dot(pAspect - aAspect, dir) * uResolution.y;
        float segLen = fullLen * uResolution.y;
        float revealLen = segLen * clamp(uLineProgress, 0.0, 1.0);
        if (along >= 0.0 && along <= revealLen + 2.0 * uDpr) {
          float pitch = 7.0 * uDpr;
          float dash = abs(fract(along / pitch) - 0.5) * pitch;
          float pxLine = dLine * uResolution.y;
          float dotRadius = 0.95 * uDpr;
          float dotShape = 1.0 - smoothstep(dotRadius * 0.45, dotRadius * 1.35, length(vec2(pxLine, dash)));
          float baseFade = smoothstep(0.0, 60.0 * uDpr, along);
          float tipFade = smoothstep(0.0, 28.0 * uDpr, segLen - along);
          float revealFade = 1.0 - smoothstep(revealLen - 22.0 * uDpr, revealLen + 2.0 * uDpr, along);
          outCol = mix(
            outCol,
            vec3(0.92, 0.94, 0.98),
            dotShape * lineVis * baseFade * tipFade * revealFade
          );
        }
      }
    }

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

export function createHalftonePipeline(
  renderer: THREE.WebGLRenderer,
  options?: HalftonePipelineOptions,
): HalftonePipeline {
  const maxSamples = renderer.capabilities.isWebGL2 ? 4 : 0;
  const requestedSamples = options?.targetSamples ?? (renderer.capabilities.isWebGL2 ? 2 : 0);
  const clampedSamples = Math.min(Math.max(Math.round(requestedSamples), 0), maxSamples);
  const enableDepthSweep = options?.enableDepthSweep ?? true;

  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: clampedSamples,
  });

  const normalDepthTarget = enableDepthSweep
    ? new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0,
      })
    : null;

  const fallbackDepthTex = enableDepthSweep ? null : createZeroDepthTexture();
  const fallbackPlaceholderTex: THREE.Texture = createZeroDepthTexture();
  const noiseTex = createNoiseTexture();

  const depthUniforms = {
    uDepthNear: { value: 1.0 },
    uDepthFar: { value: 3.0 },
  };

  const normalDepthMaterial = enableDepthSweep
    ? new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })
    : null;
  if (normalDepthMaterial) {
    normalDepthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uDepthNear = depthUniforms.uDepthNear;
      shader.uniforms.uDepthFar = depthUniforms.uDepthFar;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLinearViewZ;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvLinearViewZ = -mvPosition.z;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#define NORMAL',
          '#define NORMAL\nuniform float uDepthNear;\nuniform float uDepthFar;\nvarying float vLinearViewZ;',
        )
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nfloat dNorm = clamp(1.0 - (vLinearViewZ - uDepthNear) / max(uDepthFar - uDepthNear, 0.01), 0.12, 1.0);\ngl_FragColor = vec4(normalize(normal) * 0.5 + 0.5, dNorm);\nreturn;',
        );
    };
    normalDepthMaterial.customProgramCacheKey = () => 'maasp-normal-depth-v2';
  }

  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const trailUniformValues = Array.from(
    { length: TRAIL_CAPACITY },
    () => new THREE.Vector4(0.5, 0.5, 0, 1),
  );

  const uniforms = {
    tScene: { value: target.texture },
    tNormalDepth: { value: normalDepthTarget ? normalDepthTarget.texture : fallbackDepthTex },
    tNoise: { value: noiseTex },
    tPlaceholder: { value: fallbackPlaceholderTex },
    uHasPlaceholder: { value: 0 },
    uPlaceholderAspect: { value: 1.6 },
    uPlaceholderFocusX: { value: 0.59 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uAspect: { value: 1.0 },
    uFaceUv: { value: new THREE.Vector2(0.6, 0.62) },
    uLineEnd: { value: new THREE.Vector2(0.46, 0.43) },
    uLineOpacity: { value: 0.44 },
    uLineProgress: { value: 0 },
    uDpr: { value: 1 },
    uIsPortrait: { value: 0 },
    uExposure: { value: 0.96 },
    uHasModel: { value: 0 },
    uIntroReveal: { value: 0 },
    uTransitionPulse: { value: 0 },
    uWaveProgress: { value: 0 },
    uMenuMix: { value: 0 },
    uEmberMix: { value: 0 },
    uPointerUv: { value: new THREE.Vector2(0.5, 0.5) },
    uPointerEnergy: { value: 0 },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uTrail: { value: trailUniformValues },
    uTime: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });

  // 28×18 subdivided quad (551 vertices) hosts Ashima 4D snoise in the vertex shader.
  const quadGeo = new THREE.PlaneGeometry(2, 2, 28, 18);
  const quad = new THREE.Mesh(quadGeo, material);
  postScene.add(quad);

  return {
    render(scene, camera, params, hideForDepthPass = []) {
      uniforms.uFaceUv.value.copy(params.faceUv);
      uniforms.uLineEnd.value.copy(params.lineEndUv);
      uniforms.uLineOpacity.value = params.lineOpacity;
      uniforms.uLineProgress.value = params.lineProgress;
      uniforms.uIsPortrait.value = params.isPortrait ? 1.0 : 0.0;
      uniforms.uHasModel.value = params.hasModel;
      uniforms.uIntroReveal.value = params.introReveal;
      uniforms.uTransitionPulse.value = params.transitionPulse;
      uniforms.uWaveProgress.value = params.waveProgress;
      uniforms.uMenuMix.value = params.menuMix;
      uniforms.uEmberMix.value = params.emberMix;
      uniforms.uPointerUv.value.copy(params.pointerUv);
      uniforms.uPointerEnergy.value = params.pointerEnergy;
      uniforms.uMouse.value.copy(params.mouseNdc);
      uniforms.uTime.value = params.time;

      for (let i = 0; i < TRAIL_CAPACITY; i++) {
        const src = params.trail[i];
        if (src) {
          trailUniformValues[i].copy(src);
        } else {
          trailUniformValues[i].set(0.5, 0.5, 0, 1);
        }
      }

      const prevToneMapping = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;

      // Render auxiliary 0.35× depth/normal buffer ONLY while a transition sweep is active.
      if (normalDepthTarget && normalDepthMaterial && params.transitionPulse > 0.005) {
        depthUniforms.uDepthNear.value = params.depthNear;
        depthUniforms.uDepthFar.value = params.depthFar;
        const prevOverride = scene.overrideMaterial;
        const prevVis = hideForDepthPass.map((obj) => obj.visible);
        try {
          for (const obj of hideForDepthPass) obj.visible = false;
          scene.overrideMaterial = normalDepthMaterial;
          renderer.setRenderTarget(normalDepthTarget);
          renderer.setClearColor(0x000000, 0);
          renderer.clear(true, true, false);
          renderer.render(scene, camera);
        } finally {
          scene.overrideMaterial = prevOverride;
          for (let i = 0; i < hideForDepthPass.length; i++) {
            hideForDepthPass[i].visible = prevVis[i];
          }
        }
      }

      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      renderer.setRenderTarget(null);
      renderer.toneMapping = prevToneMapping;
      renderer.render(postScene, postCamera);
    },
    setPlaceholderTexture(tex, aspect = 1.6, focusX = 0.59) {
      uniforms.tPlaceholder.value = tex ?? fallbackPlaceholderTex;
      uniforms.uHasPlaceholder.value = tex ? 1 : 0;
      uniforms.uPlaceholderAspect.value = aspect;
      uniforms.uPlaceholderFocusX.value = focusX;
    },
    setSize(width, height, dpr) {
      const pw = Math.max(Math.round(width * dpr), 1);
      const ph = Math.max(Math.round(height * dpr), 1);
      target.setSize(pw, ph);
      if (normalDepthTarget) {
        normalDepthTarget.setSize(
          Math.max(Math.round(pw * 0.35), 1),
          Math.max(Math.round(ph * 0.35), 1),
        );
      }
      uniforms.uResolution.value.set(pw, ph);
      uniforms.uAspect.value = pw / ph;
      uniforms.uDpr.value = dpr;
    },
    dispose() {
      target.dispose();
      normalDepthTarget?.dispose();
      normalDepthMaterial?.dispose();
      fallbackDepthTex?.dispose();
      fallbackPlaceholderTex.dispose();
      noiseTex.dispose();
      quadGeo.dispose();
      material.dispose();
    },
  };
}
