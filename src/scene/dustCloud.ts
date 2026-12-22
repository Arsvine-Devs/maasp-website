import * as THREE from 'three';

export interface DustCloud {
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

export function createSilverDustCloud(count: number): DustCloud {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tones = new Float32Array(count);
  const isAccent = new Uint8Array(count);
  const seeds = new Float32Array(count * 3);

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
