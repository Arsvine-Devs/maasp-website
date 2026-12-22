import * as THREE from 'three';
import { LilToonMaterial, type LilToonShaderVariant } from '@mochiya/three-liltoon';

export const EMBER_GLOW_NAMES = new Set([
  'mat_skin_ember',
  'mat_skirt_ember',
  'mat_dress_ember',
  'mat_feathers_ember',
  'mat_crown_ember',
  'mat_sword_ember',
  'mat_nails',
]);

export function prepTex(
  tex: THREE.Texture | null | undefined,
  isColor: boolean,
): THREE.Texture | null {
  if (!tex) return null;
  tex.flipY = false;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildLilToonMaterial(
  src: THREE.MeshStandardMaterial,
  matcapHair: THREE.Texture | null,
  glowMats: LilToonMaterial[],
  flameMats: THREE.MeshBasicMaterial[],
): { mat: THREE.Material; renderOrder: number; castShadow: boolean; receiveShadow: boolean } {
  const name = src.name;
  const baseTex = prepTex(src.map, true);
  const bumpTex = prepTex(src.normalMap, false);
  const emisTex = prepTex(src.emissiveMap, true);

  if (name === 'mat_eyeshadow') {
    return {
      mat: new THREE.MeshBasicMaterial({
        name,
        map: baseTex,
        color: 0x3b2640,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      renderOrder: 1,
      castShadow: false,
      receiveShadow: false,
    };
  }
  if (name === 'mat_eyelight') {
    return {
      mat: new THREE.MeshBasicMaterial({
        name,
        map: baseTex,
        color: 0xffeef8,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      renderOrder: 2,
      castShadow: false,
      receiveShadow: false,
    };
  }
  if (name === 'mat_hair_flame') {
    const flameMat = new THREE.MeshBasicMaterial({
      name,
      map: baseTex,
      color: 0xffd27a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    flameMats.push(flameMat);
    return {
      mat: flameMat,
      renderOrder: 1,
      castShadow: false,
      receiveShadow: false,
    };
  }
  if (name === 'mat_iris_glow') {
    return {
      mat: new THREE.MeshBasicMaterial({
        name,
        map: baseTex,
        color: 0xffa8df,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      renderOrder: 2,
      castShadow: false,
      receiveShadow: false,
    };
  }

  let shaderVariant: LilToonShaderVariant = 'lilToon';
  const textures: Record<string, THREE.Texture | null> = {};
  if (baseTex) textures._MainTex = baseTex;

  let properties: Record<string, number | number[]> = {};
  let alphaTest = 0;
  let trackGlow = false;

  if (name === 'mat_face' || name === 'mat_skin') {
    properties = {
      _UseShadow: 1,
      _ShadowColor: [0.88, 0.7, 0.73, 1],
      _Shadow2ndColor: [0.74, 0.54, 0.6, 1],
      _ShadowBorder: 0.46,
      _ShadowBlur: 0.28,
      _ShadowReceive: 1,
      _UseRim: 1,
      _RimColor: [0.74, 0.84, 1.0, 1],
      _RimBorder: 0.56,
      _RimBlur: 0.36,
      _RimFresnelPower: 3.4,
      _RimEnableLighting: 0.8,
      _UseBacklight: 1,
      _BacklightColor: [0.95, 0.78, 0.84, 1],
      _BacklightMainStrength: 0.35,
      _LightMinLimit: 0.14,
      _LightMaxLimit: 0.94,
    };
  } else if (name === 'mat_sclera') {
    properties = {
      _Color: [0.94, 0.94, 0.97, 1],
      _UseShadow: 1,
      _ShadowColor: [0.7, 0.68, 0.8, 1],
      _ShadowBorder: 0.48,
      _ShadowBlur: 0.26,
      _LightMinLimit: 0.24,
      _LightMaxLimit: 0.86,
      _Cull: 2,
    };
  } else if (name === 'mat_brows' || name === 'mat_mouth') {
    properties = {
      _UseShadow: 1,
      _ShadowColor: [0.84, 0.74, 0.79, 1],
      _ShadowBorder: 0.48,
      _ShadowBlur: 0.25,
      _LightMinLimit: 0.18,
      _Cull: name === 'mat_brows' ? 0 : 2,
    };
  } else if (name === 'mat_iris') {
    shaderVariant = 'Hidden/lilToonCutout';
    alphaTest = 0.5;
    properties = {
      _Cutoff: 0.5,
      _Color: [0.94, 0.88, 0.96, 1],
      _UseShadow: 1,
      _ShadowColor: [0.54, 0.36, 0.62, 1],
      _ShadowBorder: 0.44,
      _ShadowBlur: 0.24,
      _UseEmission: 0,
      _UseMatCap: 0,
      _LightMinLimit: 0.32,
      _LightMaxLimit: 0.86,
    };
  } else if (name === 'mat_iris_ember') {
    shaderVariant = 'Hidden/lilToonCutout';
    alphaTest = 0.5;
    properties = {
      _Cutoff: 0.5,
      _Color: [0.98, 0.92, 0.96, 1],
      _UseShadow: 1,
      _ShadowColor: [0.58, 0.28, 0.52, 1],
      _ShadowBorder: 0.44,
      _ShadowBlur: 0.24,
      _UseEmission: 0,
      _UseMatCap: 0,
      _LightMinLimit: 0.36,
      _LightMaxLimit: 0.9,
    };
  } else if (name === 'mat_hair') {
    shaderVariant = 'lilToon';
    if (bumpTex) textures._BumpMap = bumpTex;
    if (matcapHair) textures._MatCapTex = matcapHair;
    properties = {
      _Cull: 0,
      _Color: [0.76, 0.81, 0.92, 1],
      _UseShadow: 1,
      _ShadowColor: [0.38, 0.48, 0.78, 1],
      _Shadow2ndColor: [0.2, 0.28, 0.56, 1],
      _ShadowBorder: 0.52,
      _ShadowBlur: 0.22,
      _ShadowReceive: 1,
      _UseBumpMap: bumpTex ? 1 : 0,
      _BumpScale: 0.45,
      _UseMatCap: matcapHair ? 1 : 0,
      _MatCapBlendMode: 1,
      _MatCapColor: [0.24, 0.34, 0.56, 1],
      _UseRim: 1,
      _RimColor: [0.46, 0.6, 0.86, 1],
      _RimBorder: 0.64,
      _RimBlur: 0.28,
      _RimFresnelPower: 3.8,
      _LightMinLimit: 0.08,
      _LightMaxLimit: 0.76,
    };
  } else if (name === 'mat_hair_ember') {
    shaderVariant = 'lilToon';
    if (bumpTex) textures._BumpMap = bumpTex;
    properties = {
      _Cull: 0,
      _Color: [0.96, 0.88, 0.84, 1],
      _UseShadow: 1,
      _ShadowColor: [0.68, 0.42, 0.38, 1],
      _Shadow2ndColor: [0.42, 0.22, 0.24, 1],
      _ShadowBorder: 0.52,
      _ShadowBlur: 0.22,
      _ShadowReceive: 1,
      _UseBumpMap: bumpTex ? 1 : 0,
      _BumpScale: 0.45,
      _UseMatCap: 0,
      _UseRim: 1,
      _RimColor: [1.0, 0.72, 0.42, 1],
      _RimBorder: 0.58,
      _RimBlur: 0.28,
      _RimFresnelPower: 3.4,
      _LightMinLimit: 0.14,
      _LightMaxLimit: 0.86,
    };
  } else if (name === 'mat_heels_ember') {
    shaderVariant = 'lilToon';
    if (bumpTex) textures._BumpMap = bumpTex;
    properties = {
      _Cull: 0,
      _UseShadow: 1,
      _ShadowColor: [0.46, 0.36, 0.42, 1],
      _Shadow2ndColor: [0.24, 0.18, 0.24, 1],
      _ShadowBorder: 0.46,
      _ShadowBlur: 0.22,
      _ShadowReceive: 1,
      _UseBumpMap: bumpTex ? 1 : 0,
      _BumpScale: 0.55,
      _UseMatCap: 0,
      _UseRim: 1,
      _RimColor: [1.0, 0.72, 0.4, 1],
      _RimBorder: 0.54,
      _RimBlur: 0.28,
      _RimFresnelPower: 3.1,
      _LightMinLimit: 0.1,
      _LightMaxLimit: 0.9,
      _UseEmission: emisTex ? 1 : 0,
      _EmissionBlend: 1.0,
      _EmissionColor: [1.0, 0.68, 0.22, 1],
    };
    if (emisTex) {
      textures._EmissionMap = emisTex;
      trackGlow = true;
    }
  } else if (EMBER_GLOW_NAMES.has(name)) {
    const isCutout =
      name === 'mat_skirt_ember' || name === 'mat_dress_ember' || name === 'mat_feathers_ember';
    shaderVariant = isCutout ? 'Hidden/lilToonCutout' : 'lilToon';
    alphaTest = name === 'mat_feathers_ember' ? 0.35 : isCutout ? 0.4 : 0;
    if (bumpTex) textures._BumpMap = bumpTex;

    const isSkin = name === 'mat_skin_ember';
    properties = {
      _Cull: 0,
      ...(isCutout ? { _Cutoff: alphaTest } : {}),
      _UseShadow: 1,
      _ShadowColor: isSkin ? [0.9, 0.68, 0.68, 1] : [0.46, 0.38, 0.44, 1],
      _Shadow2ndColor: isSkin ? [0.76, 0.5, 0.54, 1] : [0.24, 0.2, 0.26, 1],
      _ShadowBorder: 0.46,
      _ShadowBlur: isSkin ? 0.28 : 0.22,
      _ShadowReceive: 1,
      _UseBumpMap: bumpTex ? 1 : 0,
      _BumpScale: isSkin ? 0.35 : 0.6,
      _UseMatCap: 0,
      _UseRim: 1,
      _RimColor: isSkin ? [1.0, 0.78, 0.58, 1] : [1.0, 0.72, 0.44, 1],
      _RimBorder: 0.54,
      _RimBlur: 0.3,
      _RimFresnelPower: 3.1,
      _LightMinLimit: isSkin ? 0.16 : 0.1,
      _LightMaxLimit: isSkin ? 0.92 : 0.9,
    };

    if (emisTex) {
      textures._EmissionMap = emisTex;
      properties._UseEmission = 1;
      properties._EmissionBlend = 0.92;
      properties._EmissionColor =
        name === 'mat_crown_ember'
          ? [1.0, 0.76, 0.34, 1]
          : name === 'mat_sword_ember'
            ? [1.0, 0.72, 0.28, 1]
            : [1.0, 0.62, 0.22, 1];
      trackGlow = true;
    }
  } else {
    const isCutout = name === 'mat_coat_b_alpha';
    shaderVariant = isCutout ? 'Hidden/lilToonCutout' : 'lilToon';
    alphaTest = isCutout ? 0.45 : 0;
    if (bumpTex) textures._BumpMap = bumpTex;
    properties = {
      _Cull: 0,
      ...(isCutout ? { _Cutoff: 0.45 } : {}),
      _UseShadow: 1,
      _ShadowColor: [0.42, 0.46, 0.58, 1],
      _Shadow2ndColor: [0.22, 0.25, 0.35, 1],
      _ShadowBorder: 0.45,
      _ShadowBlur: 0.22,
      _ShadowReceive: 1,
      _UseBumpMap: bumpTex ? 1 : 0,
      _BumpScale: 0.65,
      _UseMatCap: 0,
      _UseRim: 1,
      _RimColor: [0.76, 0.84, 1.0, 1],
      _RimBorder: 0.54,
      _RimBlur: 0.3,
      _RimFresnelPower: 3.0,
      _LightMinLimit: 0.08,
      _LightMaxLimit: 0.9,
    };
  }

  const mat = new LilToonMaterial({
    name,
    shaderVariant,
    map: baseTex,
    alphaTest,
    properties,
    textures,
  });

  if (trackGlow) {
    glowMats.push(mat);
  }

  return { mat, renderOrder: 0, castShadow: false, receiveShadow: false };
}
