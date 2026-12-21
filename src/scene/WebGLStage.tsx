import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { enableLilToon } from '@mochiya/three-liltoon';
import {
  loadSubjectRigFromSelection,
  type PlaceholderMap,
  resolveRigSelection,
  type SubjectRig,
} from './characterRig';
import { detectDeviceTier } from './deviceTier';
import { createHalftonePipeline } from './halftonePost';
import {
  type CharacterForm,
  dampFactor,
  getPosePreset,
  getPoseVariant,
  lerpScalar,
} from './posePresets';

export interface WebGLStageProps {
  /** Active scene index: 0=hero, 1=modules, 2=interface, 3=download. */
  activeScene: number;
  /** Increments on each triggered scene transition or menu open to fire the chromatic halftone dissolve wave. */
  transitionTick: number;
  /** Whether the fullscreen menu overlay is open (triggers gentle dissolve + dim). */
  menuOpen: boolean;
}

const TRANSITION_DURATION = 0.85;
const LINE_DRAW_DURATION = 1.1;
const INTRO_REVEAL_DURATION = 0.85;
const MAX_TRAIL_SLOTS = 8;

function getScenePlaceholderSpec(
  sceneIndex: number,
): { key: 'hero' | 'modules' | 'download'; focusX: number } | null {
  if (sceneIndex === 0) return { key: 'hero', focusX: 0.59 };
  if (sceneIndex === 1) return { key: 'modules', focusX: 0.22 };
  if (sceneIndex === 3) return { key: 'download', focusX: 0.67 };
  return null;
}

interface DustCloud {
  points: THREE.Points;
  uniforms: {
    uTime: { value: number };
    uDpr: { value: number };
    uOpacity: { value: number };
    uEmberMix: { value: number };
    uMouse: { value: THREE.Vector2 };
    uMouseVel: { value: THREE.Vector2 };
  };
  setPalette: (ember: boolean) => void;
  dispose: () => void;
}

function createSilverDustCloud(count: number): DustCloud {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tones = new Float32Array(count);
  const isAccent = new Uint8Array(count);
  const seeds = new Float32Array(count * 3); // speed, phase, baseSize

  const silverBlue = new THREE.Color('#9ab6f5');
  const warmIvory = new THREE.Color('#f5f2eb');
  const emberOrange = new THREE.Color('#ff8438');
  const emberGold = new THREE.Color('#ffd7a3');

  let state = 0x51a7c3;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const stratum = i / Math.max(count, 1);

    let zMin = -1.6;
    let zMax = -0.75;
    let baseSize = 1.4 + rand() * 0.9;
    if (stratum >= 0.35 && stratum < 0.75) {
      zMin = -0.75;
      zMax = 0.05;
      baseSize = 1.7 + rand() * 1.0;
    } else if (stratum >= 0.75) {
      zMin = 0.05;
      zMax = 0.72;
      baseSize = 2.0 + rand() * 1.2;
    }

    positions[i3] = (rand() - 0.5) * 4.0;
    positions[i3 + 1] = 0.35 + rand() * 2.1;
    positions[i3 + 2] = zMin + rand() * (zMax - zMin);

    const accent = rand() < 0.64 ? 0 : 1;
    isAccent[i] = accent;
    const tone = 0.68 + rand() * 0.32;
    tones[i] = tone;

    const c = accent === 0 ? silverBlue : warmIvory;
    colors[i3] = c.r * tone;
    colors[i3 + 1] = c.g * tone;
    colors[i3 + 2] = c.b * tone;

    seeds[i3] = 0.02 + rand() * 0.052;
    seeds[i3 + 1] = rand() * Math.PI * 2;
    seeds[i3 + 2] = baseSize;
  }

  const colorAttr = new THREE.BufferAttribute(colors, 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', colorAttr);
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const uniforms = {
    uTime: { value: 0 },
    uDpr: { value: 1 },
    uOpacity: { value: 0.78 },
    uEmberMix: { value: 0 },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uMouseVel: { value: new THREE.Vector2(0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uDpr;
      uniform vec2 uMouse;
      uniform vec2 uMouseVel;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vFlare;

      void main() {
        vec3 p = position;
        float speed = aSeed.x;
        float phase = aSeed.y;
        float size = aSeed.z;

        float span = 2.1;
        p.y = 0.35 + mod(p.y - 0.35 + uTime * speed, span);
        p.x += sin(uTime * 0.26 + phase) * 0.09;
        p.z += cos(uTime * 0.22 + phase * 1.3) * 0.06;

        vec4 baseClip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vec2 ndc = baseClip.xy / max(baseClip.w, 1e-4);
        vec2 toMouse = ndc - uMouse;
        float distSq = dot(toMouse, toMouse);
        float cursorInfluence = exp(-distSq * 8.5);

        vec2 swirl = vec2(-toMouse.y, toMouse.x) * (0.14 + length(uMouseVel) * 0.25);
        vec2 push = (swirl + uMouseVel * 0.14) * cursorInfluence;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        mv.xy += push;

        float dist = max(-mv.z, 0.45);
        float flareScale = 1.0 + cursorInfluence * 0.75;
        gl_PointSize = clamp(size * uDpr * (2.2 / dist) * flareScale, 1.2 * uDpr, 6.2 * uDpr);
        gl_Position = projectionMatrix * mv;

        float yEdge = smoothstep(0.35, 0.62, p.y) * (1.0 - smoothstep(2.16, 2.45, p.y));
        vTwinkle = (0.38 + 0.62 * sin(uTime * (0.95 + speed * 8.0) + phase * 2.1)) * yEdge;
        vFlare = cursorInfluence;
        vColor = aColor;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uOpacity;
      uniform float uEmberMix;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vFlare;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float dCircle = length(c) * 2.0;
        float dBox = max(abs(c.x), abs(c.y)) * 2.25;
        float d = mix(dCircle, dBox, uEmberMix * 0.55);
        if (d > 1.0) discard;

        // Delicate astronomical pinpoint glint (slightly crisper square-ember glints for Ember).
        float core = exp(-d * d * mix(11.0, 9.5, uEmberMix));
        float halo = exp(-d * d * 3.8) * 0.36;
        float alpha = clamp((core + halo) * (vTwinkle + vFlare * 0.65) * uOpacity * 0.68, 0.0, 0.92);
        vec3 flashCol = mix(vec3(0.96, 0.95, 0.92), vec3(1.0, 0.92, 0.78), uEmberMix);
        vec3 col = mix(vColor, flashCol, core * 0.42 + vFlare * 0.35);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    uniforms,
    setPalette(ember: boolean) {
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const c = ember
          ? isAccent[i] === 0
            ? emberOrange
            : emberGold
          : isAccent[i] === 0
            ? silverBlue
            : warmIvory;
        const tone = tones[i];
        colors[i3] = c.r * tone;
        colors[i3 + 1] = c.g * tone;
        colors[i3 + 2] = c.b * tone;
      }
      colorAttr.needsUpdate = true;
      uniforms.uEmberMix.value = ember ? 1 : 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

function transitionBellCurve(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  // Peaks around u ≈ 0.20 (normalized by peak 0.3206) and decays cleanly to 0 at u = 1.
  return Math.min(1, (Math.pow(u, 0.45) * Math.pow(1 - u, 1.85)) / 0.3206);
}

function pickDifferentVariant(cur: number, len: number): number {
  if (len <= 1) return 0;
  return (cur + 1 + Math.floor(Math.random() * (len - 1))) % len;
}

function randomDwellDuration(): number {
  return 7.5 + Math.random() * 4.5;
}

function parseFormParam(raw: string | null): CharacterForm | undefined {
  if (raw === 'ember' || raw === 'normal') return raw;
  return undefined;
}

function parsePoseParam(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0) return null;
  return parsed;
}

function parseIntroParam(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(Math.max(parsed, 0), 1);
}

function setVec3(target: [number, number, number], src: readonly [number, number, number]) {
  target[0] = src[0];
  target[1] = src[1];
  target[2] = src[2];
}

function dampVec3InPlace(
  cur: [number, number, number],
  target: readonly [number, number, number],
  t: number,
) {
  cur[0] = lerpScalar(cur[0], target[0], t);
  cur[1] = lerpScalar(cur[1], target[1], t);
  cur[2] = lerpScalar(cur[2], target[2], t);
}

export function WebGLStage({ activeScene, transitionTick, menuOpen }: WebGLStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeSceneRef = useRef(activeScene);
  const menuOpenRef = useRef(menuOpen);
  const pulseStateRef = useRef({
    tick: transitionTick,
    menuOpen,
    waveTimer: TRANSITION_DURATION + 1,
  });
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    activeSceneRef.current = activeScene;
    redrawRef.current?.();
  }, [activeScene]);

  useEffect(() => {
    const state = pulseStateRef.current;
    if (transitionTick !== state.tick) {
      state.tick = transitionTick;
      state.waveTimer = 0;
      redrawRef.current?.();
    }
  }, [transitionTick]);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
    const state = pulseStateRef.current;
    if (menuOpen !== state.menuOpen) {
      state.menuOpen = menuOpen;
      state.waveTimer = 0;
    }
    redrawRef.current?.();
  }, [menuOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const searchParams = new URLSearchParams(window.location.search);
    const formParam = parseFormParam(searchParams.get('form'));
    const poseParam = parsePoseParam(searchParams.get('pose'));
    const introParam = parseIntroParam(searchParams.get('intro'));

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const profile = detectDeviceTier(renderer);
    let dprCap = profile.maxDpr;
    let slowFrameCount = 0;
    const initialDpr = Math.min(window.devicePixelRatio || 1, dprCap);

    canvas.dataset.qualityTier = profile.tier;
    canvas.dataset.characterForm = 'normal';
    canvas.dataset.poseVariant = '0';

    renderer.setPixelRatio(initialDpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = false;

    const releaseLilToon = enableLilToon(renderer);

    let activeForm: CharacterForm = formParam === 'ember' ? 'ember' : 'normal';
    const initialPreset = getPosePreset(activeSceneRef.current, activeForm);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(initialPreset.fov, 1, 0.08, 20);
    camera.position.set(...initialPreset.cameraPos);

    // Dramatic asymmetric studio lighting tuned for single-pass lilToon cel shading.
    const hemi = new THREE.HemisphereLight(0xdce6fa, 0x0b0c12, 0.34);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.3);
    keyLight.position.set(...initialPreset.keyPos);
    keyLight.target.position.set(0, 1.48, 0);
    scene.add(keyLight);
    scene.add(keyLight.target);

    const silverRim = new THREE.DirectionalLight(0xcfe0ff, 1.15);
    silverRim.position.set(...initialPreset.rimPos);
    scene.add(silverRim);

    const dustCloud = createSilverDustCloud(profile.dustCount);
    dustCloud.uniforms.uDpr.value = initialDpr;
    scene.add(dustCloud.points);
    const depthHiddenObjects = [dustCloud.points];

    const pipeline = createHalftonePipeline(renderer, {
      targetSamples: profile.targetSamples,
      enableDepthSweep: profile.enableDepthSweep,
    });

    let rig: SubjectRig | null = null;
    let rigLoaded = false;
    let cancelled = false;
    let rafId = 0;

    let loadedPlaceholders: PlaceholderMap = {};
    const placeholderCache = new Map<string, THREE.Texture>();
    const texLoader = new THREE.TextureLoader();
    let placeholderRequestId = 0;
    let lastPlaceholderScene = -1;

    const ensureScenePlaceholder = (sceneIndex: number) => {
      if (sceneIndex === lastPlaceholderScene) return;
      lastPlaceholderScene = sceneIndex;
      const spec = getScenePlaceholderSpec(sceneIndex);
      if (!spec) {
        placeholderRequestId += 1;
        pipeline.setPlaceholderTexture(null);
        return;
      }

      const formUrls = loadedPlaceholders[activeForm];
      const url = formUrls?.[spec.key];
      if (!url) {
        placeholderRequestId += 1;
        pipeline.setPlaceholderTexture(null);
        return;
      }

      const cached = placeholderCache.get(url);
      if (cached) {
        placeholderRequestId += 1;
        pipeline.setPlaceholderTexture(cached, 1.6, spec.focusX);
        return;
      }

      const reqId = ++placeholderRequestId;
      texLoader.load(
        url,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          // Upload baked sRGB WebP as RGBA8 so post shader reads sRGB values directly without double-darkening.
          tex.colorSpace = THREE.NoColorSpace;
          tex.flipY = true;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          placeholderCache.set(url, tex);
          if (reqId === placeholderRequestId) {
            pipeline.setPlaceholderTexture(tex, 1.6, spec.focusX);
            redrawRef.current?.();
          }
        },
        undefined,
        () => {
          if (reqId === placeholderRequestId) {
            pipeline.setPlaceholderTexture(null);
          }
        },
      );
    };

    let targetPtrX = 0;
    let targetPtrY = 0;
    let ptrX = 0;
    let ptrY = 0;
    let targetPtrUvX = 0.5;
    let targetPtrUvY = 0.5;
    let ptrUvX = 0.5;
    let ptrUvY = 0.5;
    let lastRawUvX = 0.5;
    let lastRawUvY = 0.5;
    let hasPointerSample = false;
    let targetPtrEnergy = 0;
    let ptrEnergy = 0;

    let targetVelX = 0;
    let targetVelY = 0;
    let mouseVelX = 0;
    let mouseVelY = 0;

    const trailCount = Math.min(Math.max(profile.trailCount, 0), MAX_TRAIL_SLOTS);
    const trail: THREE.Vector4[] = Array.from(
      { length: MAX_TRAIL_SLOTS },
      () => new THREE.Vector4(0.5, 0.5, 0, 1),
    );
    let trailHead = 0;
    let lastStampUvX = 0.5;
    let lastStampUvY = 0.5;
    let hasTrailStamp = false;

    let lineTimer = 0;
    let introRevealTimer = 0;
    let menuMix = menuOpenRef.current ? 1 : 0;

    // Organic pose-variant cycling state.
    let lastSceneIndex = activeSceneRef.current;
    let curVariantIndex =
      poseParam !== null ? poseParam % Math.max(initialPreset.poseVariants.length, 1) : 0;
    const visitedScenes = new Set<number>([activeSceneRef.current]);
    let dwellRemaining = randomDwellDuration();
    canvas.dataset.poseVariant = String(curVariantIndex);

    const initialVariant = getPoseVariant(initialPreset, curVariantIndex);

    const curCamPos: [number, number, number] = [...initialPreset.cameraPos];
    const curCamTarget: [number, number, number] = [...initialPreset.cameraTarget];
    const curPortCamPos: [number, number, number] = [...initialPreset.portraitCameraPos];
    const curPortCamTarget: [number, number, number] = [...initialPreset.portraitCameraTarget];
    let curFov = initialPreset.fov;
    const curSubjectPos: [number, number, number] = [...initialPreset.subjectPos];
    let curSubjectRotY = initialVariant.subjectRotY ?? initialPreset.subjectRotY;
    let curSubjectScale = initialPreset.subjectScale;
    const curKeyPos: [number, number, number] = [...initialPreset.keyPos];
    const curRimPos: [number, number, number] = [...initialPreset.rimPos];
    let curLineEndX = initialPreset.lineEndUv[0];
    let curLineEndY = initialPreset.lineEndUv[1];
    let curLineOpacity = initialPreset.lineOpacity;

    const faceWorld = new THREE.Vector3();
    const faceUv = new THREE.Vector2(0.58, 0.62);
    const lineEndUv = new THREE.Vector2(curLineEndX, curLineEndY);
    const pointerUv = new THREE.Vector2(0.5, 0.5);
    const mouseNdc = new THREE.Vector2(0, 0);
    const poseState = {
      subjectPos: curSubjectPos,
      subjectRotY: curSubjectRotY,
      subjectScale: curSubjectScale,
      variant: initialVariant,
    };

    const snapToPreset = (
      preset: ReturnType<typeof getPosePreset>,
      variant: ReturnType<typeof getPoseVariant>,
    ) => {
      const targetFov = variant.fov ?? preset.fov;
      setVec3(curCamPos, variant.cameraPos ?? preset.cameraPos);
      setVec3(curCamTarget, variant.cameraTarget ?? preset.cameraTarget);
      setVec3(curPortCamPos, variant.portraitCameraPos ?? preset.portraitCameraPos);
      setVec3(curPortCamTarget, variant.portraitCameraTarget ?? preset.portraitCameraTarget);
      const fovChanged = Math.abs(camera.fov - targetFov) > 1e-3;
      curFov = targetFov;
      setVec3(curSubjectPos, preset.subjectPos);
      curSubjectRotY = variant.subjectRotY ?? preset.subjectRotY;
      curSubjectScale = preset.subjectScale;
      setVec3(curKeyPos, preset.keyPos);
      setVec3(curRimPos, preset.rimPos);
      curLineEndX = preset.lineEndUv[0];
      curLineEndY = preset.lineEndUv[1];
      curLineOpacity = preset.lineOpacity;
      if (fovChanged) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }
    };

    const resize = () => {
      if (!renderer || !canvas) return;
      const w = Math.max(canvas.clientWidth || window.innerWidth, 1);
      const h = Math.max(canvas.clientHeight || window.innerHeight, 1);
      const curDpr = Math.min(window.devicePixelRatio || 1, dprCap);
      renderer.setPixelRatio(curDpr);
      renderer.setSize(w, h, false);
      pipeline.setSize(w, h, curDpr);
      dustCloud.uniforms.uDpr.value = curDpr;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();

    const onPointerMove = (ev: PointerEvent) => {
      if (reducedMotion) return;
      const w = Math.max(window.innerWidth, 1);
      const h = Math.max(window.innerHeight, 1);
      const nx = ev.clientX / w;
      const ny = 1 - ev.clientY / h;

      targetPtrX = (nx - 0.5) * 2;
      targetPtrY = (ev.clientY / h - 0.5) * 2;
      targetPtrUvX = nx;
      targetPtrUvY = ny;

      if (hasPointerSample) {
        const dx = nx - lastRawUvX;
        const dy = ny - lastRawUvY;
        const dist = Math.hypot(dx, dy);
        targetPtrEnergy = Math.min(1, targetPtrEnergy + Math.min(dist * 10.5, 0.72) + 0.06);
        targetVelX = Math.max(-1.8, Math.min(1.8, dx * 28));
        targetVelY = Math.max(-1.8, Math.min(1.8, dy * 28));
      } else {
        hasPointerSample = true;
        ptrUvX = nx;
        ptrUvY = ny;
        targetPtrEnergy = 0.25;
      }
      lastRawUvX = nx;
      lastRawUvY = ny;

      if (trailCount > 0) {
        const stampDist = Math.hypot(nx - lastStampUvX, ny - lastStampUvY);
        if (!hasTrailStamp || stampDist >= 0.012) {
          const energy = Math.min(Math.max(stampDist * 14 + 0.35, 0.35), 1.0);
          trail[trailHead].set(nx, ny, energy, 0);
          trailHead = (trailHead + 1) % trailCount;
          lastStampUvX = nx;
          lastStampUvY = ny;
          hasTrailStamp = true;
        }
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      cancelAnimationFrame(rafId);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const clock = new THREE.Clock();

    function renderFrame(elapsed: number, delta: number) {
      if (!renderer) return;
      const dt = Math.max(delta, 0);
      const sceneIndex = activeSceneRef.current;
      const preset = getPosePreset(sceneIndex, activeForm);
      const variantLen = Math.max(preset.poseVariants.length, 1);

      // Update organic pose variant index on scene switch or dwell timer.
      if (sceneIndex !== lastSceneIndex) {
        lastSceneIndex = sceneIndex;
        if (poseParam !== null) {
          curVariantIndex = poseParam % variantLen;
        } else if (visitedScenes.has(sceneIndex) && variantLen > 1) {
          curVariantIndex = pickDifferentVariant(curVariantIndex, variantLen);
        } else {
          curVariantIndex = 0;
        }
        visitedScenes.add(sceneIndex);
        dwellRemaining = randomDwellDuration();
        canvas!.dataset.poseVariant = String(curVariantIndex);
      } else if (
        !reducedMotion &&
        !menuOpenRef.current &&
        sceneIndex !== 2 &&
        poseParam === null &&
        variantLen > 1
      ) {
        dwellRemaining -= dt;
        if (dwellRemaining <= 0) {
          curVariantIndex = pickDifferentVariant(curVariantIndex, variantLen);
          dwellRemaining = randomDwellDuration();
          canvas!.dataset.poseVariant = String(curVariantIndex);
        }
      }

      const d = reducedMotion ? 1 : dampFactor(dt, 4.2);

      // Advance transition chromatic sweep envelope (0.85s clean pulse).
      let transitionPulse = 0;
      let waveProgress = 0;
      const pulseState = pulseStateRef.current;
      if (!reducedMotion && pulseState.waveTimer < TRANSITION_DURATION) {
        pulseState.waveTimer = Math.min(pulseState.waveTimer + dt, TRANSITION_DURATION);
        const u = pulseState.waveTimer / TRANSITION_DURATION;
        transitionPulse = transitionBellCurve(u);
        waveProgress = 1 - Math.pow(1 - u, 1.35);
      } else {
        pulseState.waveTimer = TRANSITION_DURATION;
      }

      if (reducedMotion) {
        menuMix = menuOpenRef.current ? 1 : 0;
      } else {
        const targetMenuMix = menuOpenRef.current ? 1 : 0;
        menuMix = lerpScalar(menuMix, targetMenuMix, dampFactor(dt, 5.6));
      }

      // Idle GPU saver when opaque Scene 2 (#interface) covers the canvas cleanly.
      if (
        rigLoaded &&
        sceneIndex === 2 &&
        !menuOpenRef.current &&
        transitionPulse === 0 &&
        menuMix < 0.01
      ) {
        slowFrameCount = 0;
        return;
      }

      // Runtime DPR safeguard when active non-Scene-2 frames consistently dip below ~22 fps.
      if (rigLoaded && sceneIndex !== 2 && !menuOpenRef.current && dt > 0) {
        if (dt > 0.045) {
          slowFrameCount += 1;
          if (slowFrameCount >= 30 && dprCap > 0.85) {
            dprCap = Math.max(0.85, Number((dprCap - 0.2).toFixed(2)));
            slowFrameCount = 0;
            resize();
          }
        } else {
          slowFrameCount = 0;
        }
      }

      const activeVariant = getPoseVariant(preset, curVariantIndex);
      const targetSubjectRotY = activeVariant.subjectRotY ?? preset.subjectRotY;
      const targetFov = activeVariant.fov ?? preset.fov;
      const targetCamPos = activeVariant.cameraPos ?? preset.cameraPos;
      const targetCamTarget = activeVariant.cameraTarget ?? preset.cameraTarget;
      const targetPortCamPos = activeVariant.portraitCameraPos ?? preset.portraitCameraPos;
      const targetPortCamTarget = activeVariant.portraitCameraTarget ?? preset.portraitCameraTarget;

      if (!rigLoaded || introParam === 0) {
        ensureScenePlaceholder(sceneIndex);
      }

      if (reducedMotion) {
        snapToPreset(preset, activeVariant);
        ptrX = 0;
        ptrY = 0;
        ptrEnergy = 0;
        mouseVelX = 0;
        mouseVelY = 0;
      } else {
        dampVec3InPlace(curCamPos, targetCamPos, d);
        dampVec3InPlace(curCamTarget, targetCamTarget, d);
        dampVec3InPlace(curPortCamPos, targetPortCamPos, d);
        dampVec3InPlace(curPortCamTarget, targetPortCamTarget, d);
        curFov = lerpScalar(curFov, targetFov, d);
        dampVec3InPlace(curSubjectPos, preset.subjectPos, d);
        curSubjectRotY = lerpScalar(curSubjectRotY, targetSubjectRotY, d);
        curSubjectScale = lerpScalar(curSubjectScale, preset.subjectScale, d);
        dampVec3InPlace(curKeyPos, preset.keyPos, d);
        dampVec3InPlace(curRimPos, preset.rimPos, d);
        curLineEndX = lerpScalar(curLineEndX, preset.lineEndUv[0], d);
        curLineEndY = lerpScalar(curLineEndY, preset.lineEndUv[1], d);
        curLineOpacity = lerpScalar(curLineOpacity, preset.lineOpacity, d);

        const pDamp = dampFactor(dt, 5.8);
        ptrX = lerpScalar(ptrX, targetPtrX, pDamp);
        ptrY = lerpScalar(ptrY, targetPtrY, pDamp);
        ptrUvX = lerpScalar(ptrUvX, targetPtrUvX, dampFactor(dt, 10.0));
        ptrUvY = lerpScalar(ptrUvY, targetPtrUvY, dampFactor(dt, 10.0));
        targetPtrEnergy *= Math.exp(-dt * 2.4);
        ptrEnergy = lerpScalar(ptrEnergy, targetPtrEnergy, dampFactor(dt, 12.0));

        const velDamp = dampFactor(dt, 8.5);
        mouseVelX = lerpScalar(mouseVelX, targetVelX, velDamp);
        mouseVelY = lerpScalar(mouseVelY, targetVelY, velDamp);
        targetVelX *= Math.exp(-dt * 6.5);
        targetVelY *= Math.exp(-dt * 6.5);

        const ageStep = dt * 0.92;
        const energyDecay = Math.exp(-dt * 2.2);
        for (let i = 0; i < trailCount; i++) {
          const stamp = trail[i];
          if (stamp.w >= 1) continue;
          stamp.w = Math.min(stamp.w + ageStep, 1);
          stamp.z *= energyDecay;
          if (stamp.w >= 1 || stamp.z < 0.004) {
            stamp.z = 0;
            stamp.w = 1;
          }
        }
      }

      // Draw diagonal sightline over 1.1s & fine placeholder cross-fade over 0.85s.
      if (rigLoaded) {
        if (reducedMotion) {
          lineTimer = LINE_DRAW_DURATION;
          introRevealTimer = INTRO_REVEAL_DURATION;
        } else {
          if (lineTimer < LINE_DRAW_DURATION) {
            lineTimer = Math.min(lineTimer + dt, LINE_DRAW_DURATION);
          }
          if (introRevealTimer < INTRO_REVEAL_DURATION) {
            introRevealTimer = Math.min(introRevealTimer + dt, INTRO_REVEAL_DURATION);
          }
        }
      }
      const lineU = lineTimer / LINE_DRAW_DURATION;
      const lineProgress = reducedMotion ? (rigLoaded ? 1 : 0) : 1 - Math.pow(1 - lineU, 3);
      const introU = Math.min(introRevealTimer / INTRO_REVEAL_DURATION, 1);
      const introReveal =
        introParam !== null
          ? introParam
          : reducedMotion
            ? rigLoaded
              ? 1
              : 0
            : 1 - Math.pow(1 - introU, 3);
      const hasModelFlag = introParam === 0 ? 0 : rigLoaded ? 1 : 0;

      // Update studio lighting angles with subtle interactive cursor tilt.
      keyLight.position.set(curKeyPos[0] + ptrX * 0.48, curKeyPos[1] - ptrY * 0.24, curKeyPos[2]);
      silverRim.position.set(curRimPos[0] - ptrX * 0.28, curRimPos[1] + ptrY * 0.14, curRimPos[2]);

      const isPortrait = camera.aspect < 0.85;
      const breatheX = reducedMotion ? 0 : Math.sin(elapsed * 0.48) * 0.012;
      const breatheY = reducedMotion ? 0 : Math.cos(elapsed * 0.36) * 0.009;

      if (isPortrait) {
        camera.position.set(
          curPortCamPos[0] + ptrX * 0.03 + breatheX,
          curPortCamPos[1] - ptrY * 0.02 + breatheY,
          curPortCamPos[2],
        );
        camera.lookAt(curPortCamTarget[0], curPortCamTarget[1], curPortCamTarget[2]);
      } else {
        camera.position.set(
          curCamPos[0] + ptrX * 0.14 + breatheX,
          curCamPos[1] - ptrY * 0.06 + breatheY,
          curCamPos[2],
        );
        camera.lookAt(curCamTarget[0], curCamTarget[1], curCamTarget[2]);
      }

      if (Math.abs(camera.fov - curFov) > 1e-3) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }

      mouseNdc.set(ptrX, -ptrY);
      dustCloud.uniforms.uTime.value = reducedMotion ? 0 : elapsed;
      dustCloud.uniforms.uOpacity.value = 0.78 * (1 - menuMix * 0.45);
      dustCloud.uniforms.uMouse.value.copy(mouseNdc);
      dustCloud.uniforms.uMouseVel.value.set(mouseVelX, mouseVelY);

      poseState.subjectPos = curSubjectPos;
      poseState.subjectRotY = curSubjectRotY;
      poseState.subjectScale = curSubjectScale;
      poseState.variant = activeVariant;

      let camDist = 1.8;
      if (rig) {
        rig.update(reducedMotion ? 0 : elapsed, dt, poseState, ptrX, ptrY, reducedMotion);
        rig.getFaceWorldPosition(faceWorld);
        camDist = camera.position.distanceTo(faceWorld);
        faceWorld.project(camera);
        faceUv.set(faceWorld.x * 0.5 + 0.5, faceWorld.y * 0.5 + 0.5);
      } else {
        faceUv.set(isPortrait ? 0.5 : 0.58, 0.62);
      }

      const depthNear = Math.max(0.2, camDist - 0.28);
      const depthFar = camDist + 0.38;

      lineEndUv.set(isPortrait ? 0.36 : curLineEndX, isPortrait ? 0.42 : curLineEndY);
      pointerUv.set(ptrUvX, ptrUvY);

      pipeline.render(
        scene,
        camera,
        {
          faceUv,
          lineEndUv,
          lineOpacity: curLineOpacity * (isPortrait ? 0.38 : 1.0),
          lineProgress,
          isPortrait,
          hasModel: hasModelFlag,
          introReveal,
          transitionPulse,
          waveProgress,
          menuMix,
          emberMix: activeForm === 'ember' ? 1 : 0,
          pointerUv,
          pointerEnergy: ptrEnergy,
          mouseNdc,
          trail,
          depthNear,
          depthFar,
          time: reducedMotion ? 0 : elapsed,
        },
        depthHiddenObjects,
      );
    }

    redrawRef.current = () => {
      if (reducedMotion) {
        renderFrame(clock.getElapsedTime(), 0);
      }
    };

    const applyFormTheme = (form: CharacterForm) => {
      activeForm = form;
      canvas.dataset.characterForm = form;
      if (form === 'ember') {
        hemi.color.setHex(0xffdfc4);
        hemi.groundColor.setHex(0x140a0a);
        hemi.intensity = 0.36;
        keyLight.color.setHex(0xffe8d2);
        keyLight.intensity = 1.38;
        silverRim.color.setHex(0xff8f4d);
        silverRim.intensity = 1.28;
        dustCloud.setPalette(true);
      } else {
        hemi.color.setHex(0xdce6fa);
        hemi.groundColor.setHex(0x0b0c12);
        hemi.intensity = 0.34;
        keyLight.color.setHex(0xfff5ec);
        keyLight.intensity = 1.3;
        silverRim.color.setHex(0xcfe0ff);
        silverRim.intensity = 1.15;
        dustCloud.setPalette(false);
      }
    };

    canvas.dataset.modelReady = 'loading';
    resolveRigSelection('/models/status.json', profile.preferLiteModel, formParam).then(
      (selection) => {
        if (cancelled) return;
        loadedPlaceholders = selection.placeholders;
        applyFormTheme(selection.form);

        const initialResolved = getPosePreset(activeSceneRef.current, selection.form);
        curVariantIndex =
          poseParam !== null ? poseParam % Math.max(initialResolved.poseVariants.length, 1) : 0;
        const initialResolvedVariant = getPoseVariant(initialResolved, curVariantIndex);
        canvas.dataset.poseVariant = String(curVariantIndex);
        snapToPreset(initialResolved, initialResolvedVariant);

        lastPlaceholderScene = -1;
        ensureScenePlaceholder(activeSceneRef.current);

        loadSubjectRigFromSelection(selection).then((loaded) => {
          if (cancelled) {
            loaded.dispose();
            return;
          }
          applyFormTheme(loaded.form);

          const resolvedPreset = getPosePreset(activeSceneRef.current, loaded.form);
          curVariantIndex =
            poseParam !== null ? poseParam % Math.max(resolvedPreset.poseVariants.length, 1) : 0;
          const loadedVariant = getPoseVariant(resolvedPreset, curVariantIndex);
          canvas.dataset.poseVariant = String(curVariantIndex);
          snapToPreset(resolvedPreset, loadedVariant);

          poseState.subjectPos = curSubjectPos;
          poseState.subjectRotY = curSubjectRotY;
          poseState.subjectScale = curSubjectScale;
          poseState.variant = loadedVariant;
          loaded.update(clock.getElapsedTime(), 0, poseState, 0, 0, reducedMotion);

          introRevealTimer = reducedMotion ? INTRO_REVEAL_DURATION : 0;
          rig = loaded;
          rigLoaded = true;
          scene.add(loaded.group);
          canvas.dataset.modelReady = loaded.hasCharacter ? 'ashley' : 'fallback';
          renderFrame(clock.getElapsedTime(), 0);
        });
      },
    );

    const loop = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      renderFrame(clock.getElapsedTime(), dt);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };
    loop();

    return () => {
      cancelled = true;
      redrawRef.current = null;
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      dustCloud.dispose();
      rig?.dispose();
      pipeline.setPlaceholderTexture(null);
      for (const tex of placeholderCache.values()) {
        tex.dispose();
      }
      placeholderCache.clear();
      pipeline.dispose();
      releaseLilToon();
      renderer?.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="webgl-canvas" aria-hidden="true" />;
}
