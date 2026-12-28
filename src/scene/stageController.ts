import * as THREE from 'three';
import { enableLilToon } from '@mochiya/three-liltoon';
import { getSceneDef } from '../lib/scenes';
import { loadSubjectRigFromSelection, resolveRigSelection, type SubjectRig } from './characterRig';
import { detectDeviceTier } from './deviceTier';
import { createSilverDustCloud } from './dustCloud';
import { createHalftonePipeline } from './halftonePost';
import {
  type CharacterForm,
  dampFactor,
  getPosePreset,
  getPoseVariant,
  lerpScalar,
} from './posePresets';
import { createPlaceholderManager } from './stagePlaceholders';
import { createPointerTracker } from './stagePointer';
import { createStagePoseState } from './stageState';

export interface StageStateInput {
  activeScene: number;
  transitionTick: number;
  menuOpen: boolean;
}

export interface StageController {
  setActiveScene: (sceneIndex: number) => void;
  setTransitionTick: (tick: number) => void;
  setMenuOpen: (open: boolean) => void;
  dispose: () => void;
}

const TRANSITION_DURATION = 0.85;
const LINE_DRAW_DURATION = 1.1;
const INTRO_REVEAL_DURATION = 0.85;

function transitionBellCurve(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return Math.min(1, (Math.pow(u, 0.45) * Math.pow(1 - u, 1.85)) / 0.3206);
}

function parseFormParam(raw: string | null): CharacterForm | undefined {
  return raw === 'ember' || raw === 'normal' ? raw : undefined;
}

function applyLightTheme(
  hemi: THREE.HemisphereLight,
  keyLight: THREE.DirectionalLight,
  silverRim: THREE.DirectionalLight,
  dustCloud: ReturnType<typeof createSilverDustCloud>,
  form: CharacterForm,
) {
  const ember = form === 'ember';
  hemi.color.setHex(ember ? 0xffdfc4 : 0xdce6fa);
  hemi.groundColor.setHex(ember ? 0x140a0a : 0x0b0c12);
  hemi.intensity = ember ? 0.36 : 0.34;
  keyLight.color.setHex(ember ? 0xffe8d2 : 0xfff5ec);
  keyLight.intensity = ember ? 1.38 : 1.3;
  silverRim.color.setHex(ember ? 0xff8f4d : 0xcfe0ff);
  silverRim.intensity = ember ? 1.28 : 1.15;
  dustCloud.setPalette(ember);
}

export function createStageController(
  canvas: HTMLCanvasElement,
  initial: StageStateInput,
): StageController | null {
  const searchParams = new URLSearchParams(window.location.search);
  const formParam = parseFormParam(searchParams.get('form'));
  const parseNum = (raw: string | null, intOnly: boolean): number | null => {
    if (raw === null || raw.trim() === '') return null;
    const p = intOnly ? Number.parseInt(raw, 10) : Number.parseFloat(raw);
    if (intOnly) return Number.isInteger(p) && p >= 0 ? p : null;
    return Number.isFinite(p) ? Math.min(Math.max(p, 0), 1) : null;
  };
  const poseParam = parseNum(searchParams.get('pose'), true);
  const introParam = parseNum(searchParams.get('intro'), false);
  const yawOffsetRaw = Number.parseFloat(searchParams.get('yawOffset') ?? '0');
  const yawOffsetRad = Number.isFinite(yawOffsetRaw) ? (yawOffsetRaw * Math.PI) / 180 : 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  let activeScene = initial.activeScene;
  let lastTick = initial.transitionTick;
  let menuOpen = initial.menuOpen;
  let waveTimer = TRANSITION_DURATION + 1;
  let lineTimer = 0;
  let introRevealTimer = 0;
  let menuMix = menuOpen ? 1 : 0;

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
  const poseRig = createStagePoseState(activeScene, activeForm, poseParam);
  canvas.dataset.poseVariant = String(poseRig.variantIndex);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(poseRig.fov, 1, 0.08, 20);
  camera.position.set(...poseRig.camPos);

  const hemi = new THREE.HemisphereLight(0xdce6fa, 0x0b0c12, 0.34);
  const keyLight = new THREE.DirectionalLight(0xfff5ec, 1.3);
  keyLight.position.set(...poseRig.keyPos);
  keyLight.target.position.set(0, 1.48, 0);
  const silverRim = new THREE.DirectionalLight(0xcfe0ff, 1.15);
  silverRim.position.set(...poseRig.rimPos);
  scene.add(hemi, keyLight, keyLight.target, silverRim);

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

  const timer = new THREE.Timer();
  timer.connect(document);
  const pointer = createPointerTracker(profile.trailCount);
  const placeholders = createPlaceholderManager(
    pipeline,
    () => cancelled,
    () => {
      if (reducedMotion) renderFrame(timer.getElapsed(), 0);
    },
  );

  const faceWorld = new THREE.Vector3();
  const faceUv = new THREE.Vector2(0.58, 0.62);
  const lineEndUv = new THREE.Vector2(poseRig.lineEndX, poseRig.lineEndY);
  const poseState = {
    subjectPos: poseRig.subjectPos,
    subjectRotY: poseRig.subjectRotY,
    subjectScale: poseRig.subjectScale,
    variant: getPoseVariant(getPosePreset(activeScene, activeForm), poseRig.variantIndex),
  };

  const applyFormTheme = (form: CharacterForm) => {
    activeForm = form;
    canvas.dataset.characterForm = form;
    applyLightTheme(hemi, keyLight, silverRim, dustCloud, form);
  };

  const resize = () => {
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
    if (!reducedMotion) pointer.handleMove(ev);
  };
  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    cancelAnimationFrame(rafId);
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('webglcontextlost', onContextLost, false);

  function renderFrame(elapsed: number, delta: number) {
    const dt = Math.max(delta, 0);
    const sceneDef = getSceneDef(activeScene);
    const preset = getPosePreset(sceneDef.index, activeForm);
    const activeVariant = poseRig.updateVariantIndex(
      sceneDef,
      preset,
      dt,
      poseParam,
      menuOpen,
      reducedMotion,
      (idx) => {
        canvas.dataset.poseVariant = String(idx);
      },
    );

    let transitionPulse = 0;
    let waveProgress = 0;
    if (!reducedMotion && waveTimer < TRANSITION_DURATION) {
      waveTimer = Math.min(waveTimer + dt, TRANSITION_DURATION);
      const u = waveTimer / TRANSITION_DURATION;
      transitionPulse = transitionBellCurve(u);
      waveProgress = 1 - Math.pow(1 - u, 1.35);
    } else {
      waveTimer = TRANSITION_DURATION;
    }

    menuMix = reducedMotion
      ? menuOpen
        ? 1
        : 0
      : lerpScalar(menuMix, menuOpen ? 1 : 0, dampFactor(dt, 5.6));

    // Skip GPU rendering while an opaque scene covers the canvas cleanly.
    if (rigLoaded && sceneDef.isOpaque && !menuOpen && transitionPulse === 0 && menuMix < 0.01) {
      slowFrameCount = 0;
      return;
    }

    if (rigLoaded && !sceneDef.isOpaque && !menuOpen && dt > 0) {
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

    if (!rigLoaded || introParam === 0) placeholders.ensureForScene(sceneDef.index, activeForm);

    poseRig.stepValues(preset, activeVariant, dt, reducedMotion);
    pointer.step(dt, reducedMotion);

    if (rigLoaded) {
      if (reducedMotion) {
        lineTimer = LINE_DRAW_DURATION;
        introRevealTimer = INTRO_REVEAL_DURATION;
      } else {
        lineTimer = Math.min(lineTimer + dt, LINE_DRAW_DURATION);
        introRevealTimer = Math.min(introRevealTimer + dt, INTRO_REVEAL_DURATION);
      }
    }
    const lineProgress = reducedMotion
      ? rigLoaded
        ? 1
        : 0
      : 1 - Math.pow(1 - lineTimer / LINE_DRAW_DURATION, 3);
    const introReveal =
      introParam !== null
        ? introParam
        : reducedMotion
          ? rigLoaded
            ? 1
            : 0
          : 1 - Math.pow(1 - Math.min(introRevealTimer / INTRO_REVEAL_DURATION, 1), 3);

    keyLight.position.set(
      poseRig.keyPos[0] + pointer.ptrX * 0.48,
      poseRig.keyPos[1] - pointer.ptrY * 0.24,
      poseRig.keyPos[2],
    );
    silverRim.position.set(
      poseRig.rimPos[0] - pointer.ptrX * 0.28,
      poseRig.rimPos[1] + pointer.ptrY * 0.14,
      poseRig.rimPos[2],
    );

    const isPortrait = camera.aspect < 0.85;
    const breatheX = reducedMotion ? 0 : Math.sin(elapsed * 0.48) * 0.012;
    const breatheY = reducedMotion ? 0 : Math.cos(elapsed * 0.36) * 0.009;
    if (isPortrait) {
      camera.position.set(
        poseRig.portCamPos[0] + pointer.ptrX * 0.03 + breatheX,
        poseRig.portCamPos[1] - pointer.ptrY * 0.02 + breatheY,
        poseRig.portCamPos[2],
      );
      camera.lookAt(...poseRig.portCamTarget);
    } else {
      camera.position.set(
        poseRig.camPos[0] + pointer.ptrX * 0.14 + breatheX,
        poseRig.camPos[1] - pointer.ptrY * 0.06 + breatheY,
        poseRig.camPos[2],
      );
      camera.lookAt(...poseRig.camTarget);
    }

    if (Math.abs(camera.fov - poseRig.fov) > 1e-3) {
      camera.fov = poseRig.fov;
      camera.updateProjectionMatrix();
    }

    dustCloud.uniforms.uTime.value = reducedMotion ? 0 : elapsed;
    dustCloud.uniforms.uOpacity.value = 0.78 * (1 - menuMix * 0.45);
    dustCloud.uniforms.uMouse.value.copy(pointer.mouseNdc);
    dustCloud.uniforms.uMouseVel.value.copy(pointer.vel);

    poseState.subjectPos = poseRig.subjectPos;
    poseState.subjectRotY = poseRig.subjectRotY + yawOffsetRad;
    poseState.subjectScale = poseRig.subjectScale;
    poseState.variant = activeVariant;

    let camDist = 1.8;
    if (rig) {
      rig.update(
        reducedMotion ? 0 : elapsed,
        dt,
        poseState,
        pointer.ptrX,
        pointer.ptrY,
        reducedMotion,
      );
      rig.getFaceWorldPosition(faceWorld);
      camDist = camera.position.distanceTo(faceWorld);
      faceWorld.project(camera);
      faceUv.set(faceWorld.x * 0.5 + 0.5, faceWorld.y * 0.5 + 0.5);
    } else {
      faceUv.set(isPortrait ? 0.5 : 0.58, 0.62);
    }

    lineEndUv.set(isPortrait ? 0.36 : poseRig.lineEndX, isPortrait ? 0.42 : poseRig.lineEndY);

    pipeline.render(
      scene,
      camera,
      {
        faceUv,
        lineEndUv,
        lineOpacity: poseRig.lineOpacity * (isPortrait ? 0.38 : 1.0),
        lineProgress,
        isPortrait,
        hasModel: introParam === 0 ? 0 : rigLoaded ? 1 : 0,
        introReveal,
        transitionPulse,
        waveProgress,
        menuMix,
        emberMix: activeForm === 'ember' ? 1 : 0,
        pointerUv: pointer.pointerUv,
        pointerEnergy: pointer.ptrEnergy,
        mouseNdc: pointer.mouseNdc,
        trail: pointer.trail,
        depthNear: Math.max(0.2, camDist - 0.28),
        depthFar: camDist + 0.38,
        time: reducedMotion ? 0 : elapsed,
      },
      depthHiddenObjects,
    );
  }

  canvas.dataset.modelReady = 'loading';
  resolveRigSelection('/models/status.json', profile.preferLiteModel, formParam).then(
    (selection) => {
      if (cancelled) return;
      placeholders.setPlaceholders(selection.placeholders);
      applyFormTheme(selection.form);

      const initialResolved = getPosePreset(activeScene, selection.form);
      poseRig.variantIndex =
        poseParam !== null ? poseParam % Math.max(initialResolved.poseVariants.length, 1) : 0;
      const initialVariant = getPoseVariant(initialResolved, poseRig.variantIndex);
      canvas.dataset.poseVariant = String(poseRig.variantIndex);
      poseRig.snap(initialResolved, initialVariant);
      placeholders.resetSceneTracking();
      placeholders.ensureForScene(activeScene, selection.form);

      loadSubjectRigFromSelection(selection).then((loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        applyFormTheme(loaded.form);
        const resolvedPreset = getPosePreset(activeScene, loaded.form);
        poseRig.variantIndex =
          poseParam !== null ? poseParam % Math.max(resolvedPreset.poseVariants.length, 1) : 0;
        const loadedVariant = getPoseVariant(resolvedPreset, poseRig.variantIndex);
        canvas.dataset.poseVariant = String(poseRig.variantIndex);
        poseRig.snap(resolvedPreset, loadedVariant);

        poseState.subjectPos = poseRig.subjectPos;
        poseState.subjectRotY = poseRig.subjectRotY + yawOffsetRad;
        poseState.subjectScale = poseRig.subjectScale;
        poseState.variant = loadedVariant;
        loaded.update(timer.getElapsed(), 0, poseState, 0, 0, reducedMotion);

        introRevealTimer = reducedMotion ? INTRO_REVEAL_DURATION : 0;
        rig = loaded;
        rigLoaded = true;
        scene.add(loaded.group);
        canvas.dataset.modelReady = loaded.hasCharacter ? 'ashley' : 'fallback';
        renderFrame(timer.getElapsed(), 0);
      });
    },
  );

  const loop = (timestamp?: number) => {
    timer.update(timestamp);
    const dt = Math.min(timer.getDelta(), 0.05);
    renderFrame(timer.getElapsed(), dt);
    if (!reducedMotion) rafId = requestAnimationFrame(loop);
  };
  loop();

  return {
    setActiveScene(sceneIndex) {
      activeScene = sceneIndex;
      if (reducedMotion) renderFrame(timer.getElapsed(), 0);
    },
    setTransitionTick(tick) {
      if (tick !== lastTick) {
        lastTick = tick;
        waveTimer = 0;
        if (reducedMotion) renderFrame(timer.getElapsed(), 0);
      }
    },
    setMenuOpen(open) {
      if (open !== menuOpen) {
        menuOpen = open;
        waveTimer = 0;
      }
      if (reducedMotion) renderFrame(timer.getElapsed(), 0);
    },
    dispose() {
      cancelled = true;
      cancelAnimationFrame(rafId);
      timer.dispose();
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      dustCloud.dispose();
      rig?.dispose();
      placeholders.dispose();
      pipeline.dispose();
      releaseLilToon();
      renderer.dispose();
    },
  };
}
