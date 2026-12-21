import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSubjectRig, type SubjectRig } from './characterRig';
import { createHalftonePipeline } from './halftonePost';
import { lerpScalar, lerpVec3, POSE_PRESETS } from './posePresets';

interface WebGLStageProps {
  /** Normalized scroll progress between hero (0) and footer (1). */
  progressRef: { current: number };
}

export function WebGLStage({ progressRef }: WebGLStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(POSE_PRESETS.hero.cameraFov, 1, 0.08, 20);
    camera.position.set(...POSE_PRESETS.hero.cameraPos);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.34;
    roomEnv.dispose();
    pmrem.dispose();

    // 4-light studio chiaroscuro rig tailored for Ashley's anime-PBR portrait
    const hemi = new THREE.HemisphereLight(0xeef2f8, 0x0b0b0e, 0.28);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4ea, 1.65);
    keyLight.position.set(-2.6, 2.2, 2.8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2eaf6, 0.32);
    fillLight.position.set(1.2, 1.4, 3.6);
    scene.add(fillLight);

    const silverRim = new THREE.DirectionalLight(0xd6e4ff, 2.5);
    silverRim.position.set(2.4, 2.3, -2.8);
    scene.add(silverRim);

    const rubyRim = new THREE.DirectionalLight(0xc83e3e, 1.05);
    rubyRim.position.set(-2.4, 1.2, -2.2);
    scene.add(rubyRim);

    const pipeline = createHalftonePipeline(renderer);

    let rig: SubjectRig | null = null;
    let cancelled = false;
    let rafId = 0;
    let targetPtrX = 0;
    let targetPtrY = 0;
    let ptrX = 0;
    let ptrY = 0;
    let smoothBlend = 0;

    const faceWorld = new THREE.Vector3();
    const faceUv = new THREE.Vector2(0.58, 0.62);
    const lineEndUv = new THREE.Vector2(0.46, 0.44);

    canvas.dataset.modelReady = 'loading';
    loadSubjectRig('/models/status.json').then((loaded) => {
      if (cancelled) {
        loaded.dispose();
        return;
      }
      rig = loaded;
      scene.add(loaded.group);
      canvas.dataset.modelReady = loaded.hasCharacter ? 'ashley' : 'fallback';
      renderFrame(0);
    });

    const resize = () => {
      if (!renderer || !canvas) return;
      const w = Math.max(canvas.clientWidth || window.innerWidth, 1);
      const h = Math.max(canvas.clientHeight || window.innerHeight, 1);
      const curDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(curDpr);
      renderer.setSize(w, h, false);
      pipeline.setSize(w, h, curDpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();

    const onPointerMove = (ev: PointerEvent) => {
      if (reducedMotion) return;
      targetPtrX = (ev.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      targetPtrY = (ev.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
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

    function renderFrame(elapsed: number) {
      if (!renderer) return;
      const desired = Math.min(Math.max(progressRef.current, 0), 1);
      smoothBlend = reducedMotion ? desired : lerpScalar(smoothBlend, desired, 0.06);
      ptrX = lerpScalar(ptrX, targetPtrX, 0.05);
      ptrY = lerpScalar(ptrY, targetPtrY, 0.05);

      const hero = POSE_PRESETS.hero;
      const footer = POSE_PRESETS.footer;
      const isPortrait = camera.aspect < 0.85;

      const camPos = lerpVec3(hero.cameraPos, footer.cameraPos, smoothBlend);
      const camTarget = lerpVec3(hero.cameraTarget, footer.cameraTarget, smoothBlend);
      const nextFov = lerpScalar(hero.cameraFov, footer.cameraFov, smoothBlend);

      if (isPortrait) {
        camera.position.set(ptrX * 0.02, 1.62 - ptrY * 0.015, 2.72);
        camera.lookAt(0.0, 1.59, 0.0);
      } else {
        camera.position.set(camPos[0] + ptrX * 0.035, camPos[1] - ptrY * 0.02, camPos[2]);
        camera.lookAt(camTarget[0], camTarget[1], camTarget[2]);
      }

      if (Math.abs(camera.fov - nextFov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }

      if (rig) {
        rig.update(reducedMotion ? 0 : elapsed, smoothBlend, ptrX, ptrY);
        rig.getFaceWorldPosition(faceWorld);
        faceWorld.project(camera);
        faceUv.set(faceWorld.x * 0.5 + 0.5, faceWorld.y * 0.5 + 0.5);
      } else {
        faceUv.set(isPortrait ? 0.5 : 0.58, 0.62);
      }

      lineEndUv.set(
        isPortrait ? 0.36 : lerpScalar(hero.lineEndUv[0], footer.lineEndUv[0], smoothBlend),
        isPortrait ? 0.42 : lerpScalar(hero.lineEndUv[1], footer.lineEndUv[1], smoothBlend),
      );
      const lineOpacity =
        lerpScalar(hero.lineOpacity, footer.lineOpacity, smoothBlend) * (isPortrait ? 0.4 : 1.0);

      pipeline.render(scene, camera, faceUv, lineEndUv, lineOpacity, isPortrait);
    }

    const loop = () => {
      renderFrame(clock.getElapsedTime());
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };
    loop();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      rig?.dispose();
      pipeline.dispose();
      envTarget.dispose();
      renderer?.dispose();
    };
  }, [progressRef]);

  return <canvas ref={canvasRef} className="webgl-canvas" aria-hidden="true" />;
}
