import * as THREE from 'three';
import {
  createNoiseTexture,
  createZeroTexture,
  HALFTONE_FRAGMENT_SHADER,
  HALFTONE_VERTEX_SHADER,
} from './halftoneShaders';

const TRAIL_CAPACITY = 8;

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

  const fallbackDepthTex = enableDepthSweep ? null : createZeroTexture();
  const fallbackPlaceholderTex: THREE.Texture = createZeroTexture();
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
    vertexShader: HALFTONE_VERTEX_SHADER,
    fragmentShader: HALFTONE_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });

  // 28×18 subdivided quad hosts Ashima 4D snoise in the vertex shader.
  const quadGeo = new THREE.PlaneGeometry(2, 2, 28, 18);
  postScene.add(new THREE.Mesh(quadGeo, material));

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
        if (src) trailUniformValues[i].copy(src);
        else trailUniformValues[i].set(0.5, 0.5, 0, 1);
      }

      const prevToneMapping = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;

      // Render auxiliary 0.35× depth/normal buffer only while a transition sweep is active.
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
          for (let i = 0; i < hideForDepthPass.length; i++)
            hideForDepthPass[i].visible = prevVis[i];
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
      normalDepthTarget?.setSize(
        Math.max(Math.round(pw * 0.35), 1),
        Math.max(Math.round(ph * 0.35), 1),
      );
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
