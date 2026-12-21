import * as THREE from 'three';
import { LilToonMaterial, type LilToonShaderVariant } from '@mochiya/three-liltoon';
import { VRMSpringBoneJoint, VRMSpringBoneManager } from '@pixiv/three-vrm-springbone';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  applyAnatomicalFingerCurl,
  createSwordMount,
  type FingerEntry,
  solveTwoBoneArmIK,
} from './armIk';
import {
  type BoneKey,
  type CharacterForm,
  dampFactor,
  lerpScalar,
  type PoseVariant,
  type Vec3,
} from './posePresets';

export interface RigPoseState {
  readonly subjectPos: Vec3;
  readonly subjectRotY: number;
  readonly subjectScale: number;
  readonly variant: PoseVariant;
}

export interface SubjectRig {
  readonly group: THREE.Group;
  readonly hasCharacter: boolean;
  readonly form: CharacterForm;
  update: (
    elapsed: number,
    delta: number,
    pose: RigPoseState,
    pointerX: number,
    pointerY: number,
    reducedMotion: boolean,
  ) => void;
  getFaceWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export interface ScenePlaceholderUrls {
  readonly hero?: string;
  readonly modules?: string;
  readonly download?: string;
}

export interface PlaceholderMap {
  readonly normal?: ScenePlaceholderUrls;
  readonly ember?: ScenePlaceholderUrls;
}

export interface RigSelection {
  readonly form: CharacterForm;
  readonly modelUrl: string | null;
  readonly placeholders: PlaceholderMap;
}

interface StatusInfo {
  modelUrl?: unknown;
  liteModelUrl?: unknown;
  emberModelUrl?: unknown;
  emberLiteModelUrl?: unknown;
  emberProbability?: unknown;
  placeholders?: unknown;
}

function parseScenePlaceholderUrls(raw: unknown): ScenePlaceholderUrls | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const hero = readUrl(rec.hero) ?? undefined;
  const modules = readUrl(rec.modules) ?? undefined;
  const download = readUrl(rec.download) ?? undefined;
  if (!hero && !modules && !download) return undefined;
  return { hero, modules, download };
}

function parsePlaceholderMap(raw: unknown): PlaceholderMap {
  if (!raw || typeof raw !== 'object') return {};
  const rec = raw as Record<string, unknown>;
  return {
    normal: parseScenePlaceholderUrls(rec.normal),
    ember: parseScenePlaceholderUrls(rec.ember),
  };
}

interface MorphEntry {
  mesh: THREE.Mesh;
  blinkIdx: number;
  smileIdx: number;
  fierceIdx: number;
  smirkIdx: number;
}

const MIXER_DRIVEN_KEYS: readonly BoneKey[] = [
  'hips',
  'spine',
  'spine1',
  'chest',
  'neck',
  'leftShoulder',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftThigh',
  'leftKnee',
  'leftAnkle',
  'rightThigh',
  'rightKnee',
  'rightAnkle',
];

const DIRECT_KEYS: readonly BoneKey[] = ['head', 'leftEye', 'rightEye'];

const LEFT_ARM_KEYS = new Set<BoneKey>(['leftUpperArm', 'leftLowerArm', 'leftHand']);
const RIGHT_ARM_KEYS = new Set<BoneKey>(['rightUpperArm', 'rightLowerArm', 'rightHand']);

const ALL_BONE_KEYS: readonly BoneKey[] = [...MIXER_DRIVEN_KEYS, ...DIRECT_KEYS];

const FINGER_RE = /^(left|right)(Index|Middle|Pinky|Ring|Thumb)(\d)$/;

const EMBER_GLOW_NAMES = new Set([
  'mat_skin_ember',
  'mat_skirt_ember',
  'mat_dress_ember',
  'mat_feathers_ember',
  'mat_crown_ember',
  'mat_sword_ember',
  'mat_nails',
]);

function readUrl(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function prepTex(tex: THREE.Texture | null | undefined, isColor: boolean): THREE.Texture | null {
  if (!tex) return null;
  tex.flipY = false;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildLilToonMaterial(
  src: THREE.MeshStandardMaterial,
  matcapHair: THREE.Texture | null,
  glowMats: LilToonMaterial[],
  flameMats: THREE.MeshBasicMaterial[],
): { mat: THREE.Material; renderOrder: number; castShadow: boolean; receiveShadow: boolean } {
  const name = src.name;
  const baseTex = prepTex(src.map, true);
  const bumpTex = prepTex(src.normalMap, false);
  const emisTex = prepTex(src.emissiveMap, true);

  // Keep transparent eye & flame overlay layers crisp.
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
    // Hat, coats, trims, ornaments — single-pass matte wool/velvet shading.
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

function setupSpringBones(root: THREE.Object3D): {
  manager: VRMSpringBoneManager;
  joints: VRMSpringBoneJoint[];
} {
  const manager = new VRMSpringBoneManager();
  const joints: VRMSpringBoneJoint[] = [];
  const springNodes: THREE.Object3D[] = [];

  root.traverse((obj) => {
    if (obj.name.startsWith('spring_')) {
      springNodes.push(obj);
    }
  });

  for (const node of springNodes) {
    let child = node.children.find((c) => c.name.startsWith('spring_')) ?? null;
    if (!child) {
      // VRMSpringBoneJoint needs a tail Object3D to compute bone rest direction & length.
      const tail = new THREE.Object3D();
      tail.name = `${node.name}_tail`;
      tail.position.set(0, -0.09, 0);
      node.add(tail);
      child = tail;
    }

    const isRibbon = node.name.includes('ribbon') || node.name.includes('bow');
    const isBang = node.name.includes('bang') || node.name.includes('top');
    const joint = new VRMSpringBoneJoint(node, child, {
      hitRadius: 0.015,
      stiffness: isBang ? 0.95 : isRibbon ? 0.65 : 0.72,
      dragForce: isRibbon ? 0.38 : 0.44,
      gravityPower: isBang ? 0.14 : 0.25,
      gravityDir: new THREE.Vector3(0, -1, 0),
    });
    manager.addJoint(joint);
    joints.push(joint);
  }

  manager.setInitState();
  return { manager, joints };
}

function buildMinimalFallback(form: CharacterForm = 'normal'): SubjectRig {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.32, 48, 48);
  const mat = new THREE.MeshStandardMaterial({
    color: form === 'ember' ? 0x2c1614 : 0x1c1d22,
    metalness: 0.35,
    roughness: 0.42,
  });
  const orb = new THREE.Mesh(geo, mat);
  orb.position.set(0, 1.48, 0);
  group.add(orb);

  return {
    group,
    hasCharacter: false,
    form,
    update(elapsed, _delta, pose, pointerX, pointerY, reducedMotion) {
      const bob = reducedMotion ? 0 : Math.sin(elapsed * 0.7) * 0.015;
      group.position.set(pose.subjectPos[0], pose.subjectPos[1] + bob, pose.subjectPos[2]);
      group.scale.setScalar(pose.subjectScale);
      group.rotation.y = pose.subjectRotY;
      orb.position.x = pointerX * 0.04;
      orb.position.y = 1.48 - pointerY * 0.03;
    },
    getFaceWorldPosition(out) {
      return out.set(group.position.x, 1.5, group.position.z);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export async function resolveRigSelection(
  statusUrl = '/models/status.json',
  preferLite = false,
  formOverride?: CharacterForm,
): Promise<RigSelection> {
  let info: StatusInfo = {};
  try {
    const res = await fetch(statusUrl, { cache: 'no-store' });
    if (res.ok) {
      info = (await res.json()) as StatusInfo;
    }
  } catch {
    return { form: formOverride ?? 'normal', modelUrl: null, placeholders: {} };
  }

  const normalUrl = readUrl(info.modelUrl);
  const normalLiteUrl = readUrl(info.liteModelUrl);
  const emberUrl = readUrl(info.emberModelUrl);
  const emberLiteUrl = readUrl(info.emberLiteModelUrl);
  const emberProb = typeof info.emberProbability === 'number' ? info.emberProbability : 0.25;

  const form: CharacterForm =
    formOverride === 'ember' && (emberUrl || emberLiteUrl)
      ? 'ember'
      : formOverride === 'normal'
        ? 'normal'
        : (emberUrl || emberLiteUrl) && Math.random() < emberProb
          ? 'ember'
          : 'normal';

  const modelUrl =
    form === 'ember'
      ? preferLite && emberLiteUrl
        ? emberLiteUrl
        : (emberUrl ?? emberLiteUrl)
      : preferLite && normalLiteUrl
        ? normalLiteUrl
        : (normalUrl ?? normalLiteUrl);

  return {
    form,
    modelUrl,
    placeholders: parsePlaceholderMap(info.placeholders),
  };
}

export async function loadSubjectRigFromSelection(selection: RigSelection): Promise<SubjectRig> {
  const { form, modelUrl } = selection;
  if (!modelUrl) {
    return buildMinimalFallback(form);
  }

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  const texLoader = new THREE.TextureLoader();
  const loadMatcap = (url: string): Promise<THREE.Texture | null> =>
    texLoader
      .loadAsync(url)
      .then((t) => {
        t.flipY = false;
        t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        return t;
      })
      .catch(() => null);

  try {
    const [gltf, matcapHair] = await Promise.all([
      gltfLoader.loadAsync(modelUrl),
      form === 'normal' ? loadMatcap('/models/matcap-hair.webp') : Promise.resolve(null),
    ]);
    dracoLoader.dispose();

    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name !== 'emberSword' && obj.name !== 'EmberSword') {
        box.expandByObject(obj);
      }
    });
    if (box.isEmpty()) box.setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const targetHeight = form === 'ember' ? 1.86 : 1.78;
    const normScale = targetHeight / Math.max(size.y, 0.001);
    model.scale.setScalar(normScale);
    model.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);

    const morphMeshes: MorphEntry[] = [];
    const oldMaterials = new Set<THREE.Material>();
    const newMaterials = new Set<THREE.Material>();
    const glowMats: LilToonMaterial[] = [];
    const flameMats: THREE.MeshBasicMaterial[] = [];
    const boneMap = new Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>();
    const fingers: FingerEntry[] = [];

    const wantedBones = new Set<string>(ALL_BONE_KEYS);

    model.traverse((obj) => {
      if (obj instanceof THREE.Bone) {
        if (wantedBones.has(obj.name)) {
          boneMap.set(obj.name as BoneKey, { bone: obj, rest: obj.quaternion.clone() });
        } else {
          const fm = FINGER_RE.exec(obj.name);
          if (fm) {
            fingers.push({
              bone: obj,
              rest: obj.quaternion.clone(),
              isLeft: fm[1] === 'left',
              isThumb: fm[2] === 'Thumb',
              jointIndex: Number(fm[3]),
            });
          }
        }
        return;
      }

      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;

      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (srcMat instanceof THREE.MeshStandardMaterial) {
        oldMaterials.add(srcMat);
        const built = buildLilToonMaterial(srcMat, matcapHair, glowMats, flameMats);
        obj.material = built.mat;
        obj.renderOrder = built.renderOrder;
        obj.castShadow = built.castShadow;
        obj.receiveShadow = built.receiveShadow;
        newMaterials.add(built.mat);
      }

      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        const dict = obj.morphTargetDictionary;
        morphMeshes.push({
          mesh: obj,
          blinkIdx: typeof dict.blink === 'number' ? dict.blink : -1,
          smileIdx: typeof dict.smile === 'number' ? dict.smile : -1,
          fierceIdx: typeof dict.fierce === 'number' ? dict.fierce : -1,
          smirkIdx: typeof dict.smirk === 'number' ? dict.smirk : -1,
        });
      }
    });

    for (const m of oldMaterials) m.dispose();

    // Play embedded Pixiv IdleLoop mocap animation.
    const mixer = new THREE.AnimationMixer(model);
    if (gltf.animations.length > 0) {
      const action = mixer.clipAction(gltf.animations[0]);
      action.timeScale = 0.92;
      action.play();
      mixer.update(0.4); // Start mid-poise so frame 0 looks graceful immediately.
    }

    const savedMixerQ = new Map<BoneKey, THREE.Quaternion>();
    for (const key of MIXER_DRIVEN_KEYS) {
      const entry = boneMap.get(key);
      if (entry) savedMixerQ.set(key, entry.bone.quaternion.clone());
    }

    // Attach real-time Verlet spring physics to hair, ahoge, bow & ribbons.
    const { manager: springManager, joints: springJoints } = setupSpringBones(model);
    const headBone = boneMap.get('head')?.bone ?? null;
    const rawSword = model.getObjectByName('emberSword') ?? null;
    const swordMount = rawSword ? createSwordMount(rawSword) : null;
    let attachedSwordSide: 'left' | 'right' | null = null;

    const leftUpperArm = boneMap.get('leftUpperArm')?.bone ?? null;
    const leftLowerArm = boneMap.get('leftLowerArm')?.bone ?? null;
    const leftHand = boneMap.get('leftHand')?.bone ?? null;
    const rightUpperArm = boneMap.get('rightUpperArm')?.bone ?? null;
    const rightLowerArm = boneMap.get('rightLowerArm')?.bone ?? null;
    const rightHand = boneMap.get('rightHand')?.bone ?? null;

    const group = new THREE.Group();
    group.add(model);

    const euler = new THREE.Euler();
    const deltaQ = new THREE.Quaternion();
    const windDir = new THREE.Vector3();
    const curBoneAngles = new Map<BoneKey, [number, number, number]>();
    for (const key of ALL_BONE_KEYS) {
      curBoneAngles.set(key, [0, 0, 0]);
    }
    const prevLeftArmQ = {
      upper: leftUpperArm ? leftUpperArm.quaternion.clone() : new THREE.Quaternion(),
      lower: leftLowerArm ? leftLowerArm.quaternion.clone() : new THREE.Quaternion(),
      hand: leftHand ? leftHand.quaternion.clone() : new THREE.Quaternion(),
    };
    const prevRightArmQ = {
      upper: rightUpperArm ? rightUpperArm.quaternion.clone() : new THREE.Quaternion(),
      lower: rightLowerArm ? rightLowerArm.quaternion.clone() : new THREE.Quaternion(),
      hand: rightHand ? rightHand.quaternion.clone() : new THREE.Quaternion(),
    };
    let curLeftCurl = 0.28;
    let curRightCurl = swordMount ? 1.24 : 0.28;
    let curSmile = form === 'ember' ? 0 : 0.24;
    let curFierce = form === 'ember' ? 0.72 : 0;
    let curSmirk = form === 'ember' ? 0.25 : 0;
    let hasAppliedPose = false;

    return {
      group,
      hasCharacter: true,
      form,
      update(elapsed, delta, pose, pointerX, pointerY, reducedMotion) {
        group.position.set(pose.subjectPos[0], pose.subjectPos[1], pose.subjectPos[2]);
        group.scale.setScalar(pose.subjectScale);
        group.rotation.y = pose.subjectRotY;

        // Restore clean pre-additive mixer quaternions so constant tracks never accumulate deltaQ.
        for (const key of MIXER_DRIVEN_KEYS) {
          const entry = boneMap.get(key);
          const saved = savedMixerQ.get(key);
          if (entry && saved) entry.bone.quaternion.copy(saved);
        }

        mixer.update(reducedMotion ? 0 : Math.max(delta, 0));

        for (const key of MIXER_DRIVEN_KEYS) {
          const entry = boneMap.get(key);
          const saved = savedMixerQ.get(key);
          if (entry && saved) saved.copy(entry.bone.quaternion);
        }

        const d = reducedMotion || !hasAppliedPose ? 1 : dampFactor(delta, 2.8);
        const dIk = reducedMotion || !hasAppliedPose ? 1 : dampFactor(delta, 3.6);
        const isFirstPoseSnap = !hasAppliedPose;
        const targetBones = pose.variant.bones;
        const leftIkTarget = pose.variant.leftArm;
        const rightIkTarget = pose.variant.rightArm;

        // Attach rigid sword mount to whichever hand holds the greatsword for this variant.
        const desiredSwordSide: 'left' | 'right' = pose.variant.swordHand ?? 'right';
        if (swordMount && desiredSwordSide !== attachedSwordSide) {
          const targetHand = boneMap.get(
            desiredSwordSide === 'left' ? 'leftHand' : 'rightHand',
          )?.bone;
          if (targetHand) {
            swordMount.attachToHand(targetHand, desiredSwordSide);
            attachedSwordSide = desiredSwordSide;
          }
        }

        // Layer damped pose offsets + subtle irrational-ratio micro-sway onto torso/shoulder bones.
        // Arms driven by Two-Bone IK skip additive angles cleanly.
        for (const key of MIXER_DRIVEN_KEYS) {
          if (leftIkTarget && LEFT_ARM_KEYS.has(key)) continue;
          if (rightIkTarget && RIGHT_ARM_KEYS.has(key)) continue;

          const cur = curBoneAngles.get(key);
          if (!cur) continue;
          const target = targetBones[key] ?? [0, 0, 0];
          const baseRx = lerpScalar(cur[0], target[0], d);
          const baseRy = lerpScalar(cur[1], target[1], d);
          const baseRz = lerpScalar(cur[2], target[2], d);
          cur[0] = baseRx;
          cur[1] = baseRy;
          cur[2] = baseRz;

          const entry = boneMap.get(key);
          if (!entry) continue;

          let rx = baseRx;
          let ry = baseRy;
          let rz = baseRz;
          if (!reducedMotion) {
            if (key === 'spine') {
              rx += Math.sin(elapsed * 0.41) * 0.012;
              rz += Math.sin(elapsed * 0.53 + 1.1) * 0.014;
            } else if (key === 'chest') {
              ry += Math.sin(elapsed * 0.67 + 0.4) * 0.016;
            } else if (key === 'leftUpperArm') {
              rx += Math.sin(elapsed * 0.53 + 2.3) * 0.015;
              rz += Math.sin(elapsed * 0.41 + 0.8) * 0.014;
            } else if (key === 'rightUpperArm') {
              rx += Math.sin(elapsed * 0.67 + 1.7) * 0.015;
              rz += Math.sin(elapsed * 0.41 + 3.1) * 0.014;
            }
          }

          if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) > 1e-4) {
            euler.set(rx, ry, rz, 'XYZ');
            deltaQ.setFromEuler(euler);
            entry.bone.quaternion.premultiply(deltaQ);
          }
        }

        // Reset direct bones from rest quaternion before applying pose, sway, and cursor gaze.
        for (const key of DIRECT_KEYS) {
          const cur = curBoneAngles.get(key);
          if (!cur) continue;
          const target = targetBones[key] ?? [0, 0, 0];
          const baseRx = lerpScalar(cur[0], target[0], d);
          const baseRy = lerpScalar(cur[1], target[1], d);
          const baseRz = lerpScalar(cur[2], target[2], d);
          cur[0] = baseRx;
          cur[1] = baseRy;
          cur[2] = baseRz;

          const entry = boneMap.get(key);
          if (!entry) continue;
          let rx = baseRx;
          let ry = baseRy;
          let rz = baseRz;
          if (key === 'head') {
            if (!reducedMotion) {
              rx += Math.sin(elapsed * 0.37) * 0.025;
              ry += Math.sin(elapsed * 0.55) * 0.055;
              rz += Math.sin(elapsed * 0.37 + 0.9) * 0.032;
            }
            rx += pointerY * 0.08;
            ry += pointerX * 0.16;
          } else {
            rx += pointerY * 0.05;
            ry += pointerX * 0.12;
          }
          euler.set(rx, ry, rz, 'XYZ');
          deltaQ.setFromEuler(euler);
          entry.bone.quaternion.copy(entry.rest).multiply(deltaQ);
        }

        // Solve Two-Bone Analytical Arm IK in character-root (group) meters after torso/shoulder transforms.
        const breathOffsetY = reducedMotion ? 0 : Math.sin(elapsed * 1.1) * 0.006;
        if (leftIkTarget && leftUpperArm && leftLowerArm && leftHand) {
          const solved = solveTwoBoneArmIK(
            group,
            leftUpperArm,
            leftLowerArm,
            leftHand,
            'left',
            leftIkTarget,
            breathOffsetY,
          );
          prevLeftArmQ.upper.slerp(solved.upperQ, dIk);
          prevLeftArmQ.lower.slerp(solved.lowerQ, dIk);
          prevLeftArmQ.hand.slerp(solved.handQ, dIk);
          leftUpperArm.quaternion.copy(prevLeftArmQ.upper);
          leftLowerArm.quaternion.copy(prevLeftArmQ.lower);
          leftHand.quaternion.copy(prevLeftArmQ.hand);
        }
        if (rightIkTarget && rightUpperArm && rightLowerArm && rightHand) {
          const solved = solveTwoBoneArmIK(
            group,
            rightUpperArm,
            rightLowerArm,
            rightHand,
            'right',
            rightIkTarget,
            breathOffsetY,
          );
          prevRightArmQ.upper.slerp(solved.upperQ, dIk);
          prevRightArmQ.lower.slerp(solved.lowerQ, dIk);
          prevRightArmQ.hand.slerp(solved.handQ, dIk);
          rightUpperArm.quaternion.copy(prevRightArmQ.upper);
          rightLowerArm.quaternion.copy(prevRightArmQ.lower);
          rightHand.quaternion.copy(prevRightArmQ.hand);
        }
        model.updateMatrixWorld(true);

        // Smooth anatomical finger curl around measured pinky->index hand axes.
        const targetLeftCurl =
          leftIkTarget?.fingerCurl ?? (attachedSwordSide === 'left' ? 1.24 : 0.28);
        const targetRightCurl =
          rightIkTarget?.fingerCurl ?? (attachedSwordSide === 'right' ? 1.24 : 0.28);
        curLeftCurl = lerpScalar(curLeftCurl, targetLeftCurl, dIk);
        curRightCurl = lerpScalar(curRightCurl, targetRightCurl, dIk);
        applyAnatomicalFingerCurl(fingers, curLeftCurl, curRightCurl);

        // Settle spring bones immediately after the first pose snap so frame 0 has zero whip.
        if (isFirstPoseSnap) {
          springManager.reset();
        }

        // Update Verlet spring physics with subtle ambient breeze.
        if (!reducedMotion && delta > 0) {
          windDir
            .set(Math.sin(elapsed * 0.85) * 0.16, -1.0, Math.cos(elapsed * 0.6) * 0.1)
            .normalize();
          for (const j of springJoints) {
            j.settings.gravityDir.copy(windDir);
          }
          springManager.update(delta);
        }

        // Gentle emissive and flame-aura pulsing for Ember form.
        if (flameMats.length > 0) {
          const flameOpacity = reducedMotion
            ? 0.9
            : 0.76 + 0.22 * Math.sin(elapsed * 7.3) * Math.sin(elapsed * 3.1);
          for (const fm of flameMats) {
            fm.opacity = flameOpacity;
          }
        }
        if (glowMats.length > 0) {
          const glowPulse = reducedMotion ? 0.92 : 0.84 + 0.16 * Math.sin(elapsed * 2.1);
          for (const gm of glowMats) {
            gm.setProperty('_EmissionBlend', glowPulse);
          }
        }

        // Periodic blinking (with occasional soft double-blink).
        let blinkWeight = 0;
        if (!reducedMotion && elapsed > 0.9) {
          const cycleIdx = Math.floor((elapsed - 0.9) / 4.2);
          const local = (elapsed - 0.9) % 4.2;
          if (local < 0.16) {
            blinkWeight = Math.sin((local / 0.16) * Math.PI);
          } else if (cycleIdx % 3 === 1 && local >= 0.24 && local < 0.39) {
            blinkWeight = Math.sin(((local - 0.24) / 0.15) * Math.PI) * 0.88;
          }
        }

        // Smoothly damp facial expression weights across variants.
        const expr = pose.variant.expression;
        const pointerBoost = reducedMotion
          ? 0
          : Math.min(Math.hypot(pointerX, pointerY) * 0.12, 0.12);
        const fallbackSmile = reducedMotion
          ? 0.28
          : 0.2 + (Math.sin(elapsed * 0.62) * 0.5 + 0.5) * 0.24 + pointerBoost;

        const targetSmile =
          typeof expr?.smile === 'number'
            ? expr.smile
            : form === 'ember'
              ? 0.0
              : Math.min(fallbackSmile, 0.58);
        const targetFierce =
          typeof expr?.fierce === 'number' ? expr.fierce : form === 'ember' ? 0.72 : 0.0;
        const targetSmirk =
          typeof expr?.smirk === 'number' ? expr.smirk : form === 'ember' ? 0.25 : 0.0;

        curSmile = lerpScalar(curSmile, targetSmile, d);
        curFierce = lerpScalar(curFierce, targetFierce, d);
        curSmirk = lerpScalar(curSmirk, targetSmirk, d);

        hasAppliedPose = true;

        for (const entry of morphMeshes) {
          const inf = entry.mesh.morphTargetInfluences;
          if (!inf) continue;
          if (entry.blinkIdx >= 0 && inf.length > entry.blinkIdx) inf[entry.blinkIdx] = blinkWeight;
          if (entry.smileIdx >= 0 && inf.length > entry.smileIdx) {
            inf[entry.smileIdx] = Math.min(Math.max(curSmile, 0), 1);
          }
          if (entry.fierceIdx >= 0 && inf.length > entry.fierceIdx) {
            inf[entry.fierceIdx] = Math.min(Math.max(curFierce, 0), 1);
          }
          if (entry.smirkIdx >= 0 && inf.length > entry.smirkIdx) {
            inf[entry.smirkIdx] = Math.min(Math.max(curSmirk, 0), 1);
          }
        }
      },
      getFaceWorldPosition(out) {
        group.updateMatrixWorld(true);
        if (headBone) {
          headBone.getWorldPosition(out);
          out.y += 0.06;
          return out;
        }
        return out.set(0, form === 'ember' ? 1.62 : 1.56, 0);
      },
      dispose() {
        mixer.stopAllAction();
        matcapHair?.dispose();
        for (const mat of newMaterials) mat.dispose();
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
          }
        });
      },
    };
  } catch (err) {
    dracoLoader.dispose();
    console.error('[maasp-stage] failed to load character model:', err);
    return buildMinimalFallback(form);
  }
}

export async function loadSubjectRig(
  statusUrl = '/models/status.json',
  preferLite = false,
  formOverride?: CharacterForm,
): Promise<SubjectRig> {
  const selection = await resolveRigSelection(statusUrl, preferLite, formOverride);
  return loadSubjectRigFromSelection(selection);
}
