import * as THREE from 'three';

export interface HalftonePipeline {
  render: (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    faceUv: THREE.Vector2,
    lineEndUv: THREE.Vector2,
    lineOpacity: number,
    isPortrait: boolean,
  ) => void;
  setSize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D tScene;
  uniform vec2 uResolution;
  uniform vec2 uFaceUv;
  uniform vec2 uLineEnd;
  uniform float uLineOpacity;
  uniform float uDpr;
  uniform float uIsPortrait;
  uniform float uExposure;

  varying vec2 vUv;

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

  float distToSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    return length(pa - ba * h);
  }

  void main() {
    vec3 bg = vec3(0.0431, 0.0431, 0.0510); // #0B0B0D
    vec2 px = gl_FragCoord.xy;
    float aspect = uResolution.x / max(uResolution.y, 1.0);

    // Sample offscreen HDR render target (straight alpha composited over obsidian).
    vec4 raw = texture2D(tScene, vUv);
    float alpha = clamp(raw.a, 0.0, 1.0);
    vec3 colorSrgb = linearToSrgb(acesFilm(raw.rgb * uExposure));

    // Subtle rich contrast curve keeps dark fabrics velvety obsidian.
    colorSrgb = mix(colorSrgb, pow(max(colorSrgb, vec3(0.0)), vec3(1.12)), 0.45);

    // Aspect-corrected distance from projected face center.
    vec2 dFace = vUv - uFaceUv;
    dFace.x *= aspect;
    float faceDist = length(dFace);

    // Generous razor-sharp focal clarity zone over Ashley's face, eyes, hair & collar bow.
    float clearRadius = mix(0.32, 0.30, uIsPortrait);
    float clearMask = 1.0 - smoothstep(clearRadius * 0.72, clearRadius * 1.48, faceDist);

    // Refined fine square micro-dot matrix (Autopilot studio halftone).
    float cell = max(3.8, 4.6 * uDpr);
    vec2 gridUv = fract(px / cell) - 0.5;
    float sqDist = max(abs(gridUv.x), abs(gridUv.y));
    vec2 cellCenter = (floor(px / cell) + 0.5) * cell / uResolution;
    vec4 cellRaw = texture2D(tScene, clamp(cellCenter, 0.0, 1.0));
    float cellAlpha = clamp(cellRaw.a, 0.0, 1.0);
    vec3 cellCol = linearToSrgb(acesFilm(cellRaw.rgb * uExposure));
    cellCol = mix(cellCol, pow(max(cellCol, vec3(0.0)), vec3(1.12)), 0.45);
    float cellLum = dot(cellCol, vec3(0.2126, 0.7152, 0.0722));

    // Very quiet background dot matrix.
    float bgDot = 1.0 - smoothstep(0.10, 0.16, length(gridUv));
    vec3 composedBg = bg + vec3(0.022) * bgDot;

    vec3 direct = mix(composedBg, colorSrgb, alpha);

    // Subtle halftone dissolve focused on outer silhouette rim, shadows & lower fade.
    float edgeZone = smoothstep(0.06, 0.80, cellAlpha) * (1.0 - smoothstep(0.76, 0.99, cellAlpha));
    float shadowZone = (1.0 - smoothstep(0.05, 0.32, cellLum)) * cellAlpha;
    float lowerDissolve = (1.0 - smoothstep(0.08, 0.40, vUv.y)) * cellAlpha;
    float halftoneStrength = clamp(
      (1.0 - clearMask) * max(edgeZone * 0.65, max(shadowZone * 0.36, lowerDissolve * 0.56)),
      0.0,
      0.62
    );

    float dotHalf = clamp(0.11 + cellLum * 0.28 + edgeZone * 0.08, 0.0, 0.40);
    float dotMask = 1.0 - smoothstep(dotHalf - 0.08, dotHalf + 0.08, sqDist);

    vec3 fringeTone = mix(vec3(0.60, 0.68, 0.80), vec3(0.84, 0.78, 0.74), smoothstep(-0.3, 0.3, dFace.x));
    vec3 dotColor = mix(cellCol * 0.92, fringeTone, edgeZone * 0.26);
    vec3 halftoneCol = mix(composedBg, dotColor, dotMask);

    vec3 outCol = mix(direct, halftoneCol, halftoneStrength);

    // Smooth bottom vignette dissolves lower coat seamlessly into #0B0B0D behind wordmark.
    float bottomFade = smoothstep(0.04, mix(0.36, 0.34, uIsPortrait), vUv.y);
    outCol = mix(bg, outCol, mix(0.06, 1.0, bottomFade));

    // Subtle outer vignette around edges for cinema depth.
    vec2 vEdge = (vUv - vec2(0.56, 0.56)) * vec2(aspect * 0.62, 0.88);
    float vig = 1.0 - smoothstep(0.55, 1.15, length(vEdge));
    outCol = mix(bg, outCol, mix(0.68, 1.0, vig));

    // Single razor-sharp diagonal dotted sightline rising toward shoulder edge.
    if (uLineOpacity > 0.005) {
      vec2 pStart = vec2(0.05, 0.05);
      vec2 pAspect = vec2(vUv.x * aspect, vUv.y);
      vec2 aAspect = vec2(pStart.x * aspect, pStart.y);
      vec2 bAspect = vec2(uLineEnd.x * aspect, uLineEnd.y);
      float dLine = distToSegment(pAspect, aAspect, bAspect);
      vec2 dir = normalize(bAspect - aAspect);
      float along = dot(pAspect - aAspect, dir) * uResolution.y;
      float segLen = length(bAspect - aAspect) * uResolution.y;
      if (along >= 0.0 && along <= segLen) {
        float pitch = 7.0 * uDpr;
        float dash = abs(fract(along / pitch) - 0.5) * pitch;
        float pxLine = dLine * uResolution.y;
        float dotRadius = 1.0 * uDpr;
        float dotShape = 1.0 - smoothstep(dotRadius * 0.45, dotRadius * 1.35, length(vec2(pxLine, dash)));
        float baseFade = smoothstep(0.0, 60.0 * uDpr, along);
        float tipFade = smoothstep(0.0, 28.0 * uDpr, segLen - along);
        outCol = mix(outCol, vec3(0.95, 0.96, 0.97), dotShape * uLineOpacity * baseFade * tipFade);
      }
    }

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

export function createHalftonePipeline(renderer: THREE.WebGLRenderer): HalftonePipeline {
  const useHalfFloat =
    renderer.capabilities.isWebGL2 &&
    (renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float'));

  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  });

  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    tScene: { value: target.texture },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uFaceUv: { value: new THREE.Vector2(0.6, 0.62) },
    uLineEnd: { value: new THREE.Vector2(0.46, 0.43) },
    uLineOpacity: { value: 0.48 },
    uDpr: { value: 1 },
    uIsPortrait: { value: 0 },
    uExposure: { value: 0.94 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeo, material);
  postScene.add(quad);

  return {
    render(scene, camera, faceUv, lineEndUv, lineOpacity, isPortrait) {
      uniforms.uFaceUv.value.copy(faceUv);
      uniforms.uLineEnd.value.copy(lineEndUv);
      uniforms.uLineOpacity.value = lineOpacity;
      uniforms.uIsPortrait.value = isPortrait ? 1.0 : 0.0;

      const prevToneMapping = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      renderer.setRenderTarget(null);
      renderer.toneMapping = prevToneMapping;
      renderer.render(postScene, postCamera);
    },
    setSize(width, height, dpr) {
      const pw = Math.max(Math.round(width * dpr), 1);
      const ph = Math.max(Math.round(height * dpr), 1);
      target.setSize(pw, ph);
      uniforms.uResolution.value.set(pw, ph);
      uniforms.uDpr.value = dpr;
    },
    dispose() {
      target.dispose();
      quadGeo.dispose();
      material.dispose();
    },
  };
}
