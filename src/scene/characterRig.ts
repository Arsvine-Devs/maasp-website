import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  type BoneKey,
  lerpScalar,
  lerpVec3,
  POSE_PRESETS,
  type SceneKeyframe,
} from './posePresets';

export interface SubjectRig {
  readonly group: THREE.Group;
  readonly hasCharacter: boolean;
  update: (elapsed: number, blend: number, pointerX: number, pointerY: number) => void;
  getFaceWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

const BONE_NAMES: readonly BoneKey[] = [
  'hips',
  'spine',
  'spine1',
  'chest',
  'neck',
  'head',
  'leftEye',
  'rightEye',
  'leftShoulder',
  'rightShoulder',
  'leftUpperArm',
  'rightUpperArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftHand',
  'rightHand',
];

const FINGER_RE = /^(left|right)(Index|Middle|Pinky|Ring|Thumb)(\d)$/;

function mapBones(root: THREE.Object3D): {
  primary: Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>;
  fingers: { bone: THREE.Bone; rest: THREE.Quaternion; isLeft: boolean; isThumb: boolean }[];
} {
  const primary = new Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>();
  const fingers: { bone: THREE.Bone; rest: THREE.Quaternion; isLeft: boolean; isThumb: boolean }[] =
    [];
  const wanted = new Set<string>(BONE_NAMES);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Bone)) return;
    if (wanted.has(obj.name)) {
      primary.set(obj.name as BoneKey, { bone: obj, rest: obj.quaternion.clone() });
      return;
    }
    const m = FINGER_RE.exec(obj.name);
    if (m) {
      fingers.push({
        bone: obj,
        rest: obj.quaternion.clone(),
        isLeft: m[1] === 'left',
        isThumb: m[2] === 'Thumb',
      });
    }
  });
  return { primary, fingers };
}

function enhanceAnimePbrMaterial(mat: THREE.Material, mesh: THREE.Mesh): void {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return;
  const name = mat.name;

  if (name === 'mat_face' || name === 'mat_skin') {
    mat.envMapIntensity = 0.16;
    mat.roughness = 0.9;
    mat.metalness = 0.0;
    if (mat.map) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = name === 'mat_face' ? 0.04 : 0.03;
    }
  } else if (name === 'mat_brows') {
    mat.envMapIntensity = 0.12;
    mat.depthWrite = true;
    if (mat.map) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = 0.04;
    }
  } else if (name === 'mat_sclera') {
    mat.envMapIntensity = 0.22;
    if (mat.map) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = 0.08;
    }
  } else if (name === 'mat_iris') {
    mat.envMapIntensity = 0.5;
    if (mat.map) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = 0.2;
    }
  } else if (name === 'mat_eyeshadow') {
    mat.depthWrite = false;
    mat.transparent = true;
    mesh.renderOrder = 1;
  } else if (name === 'mat_eyelight') {
    mat.depthWrite = false;
    mat.transparent = true;
    mesh.renderOrder = 2;
    if (mat.map) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = 0.72;
    }
  } else if (name === 'mat_hair') {
    mat.envMapIntensity = 0.42;
    mat.roughness = 0.54;
  } else {
    // Hat, coats, trims, ornaments — restrained silver speculars on velvety obsidian fabrics.
    mat.envMapIntensity = 0.56;
  }
  mat.needsUpdate = true;
}

function buildMinimalFallback(): SubjectRig {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.32, 48, 48);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1c1d22,
    metalness: 0.35,
    roughness: 0.42,
  });
  const orb = new THREE.Mesh(geo, mat);
  orb.position.set(0, 1.48, 0);
  group.add(orb);

  return {
    group,
    hasCharacter: false,
    update(elapsed, blend, pointerX, pointerY) {
      const hero = POSE_PRESETS.hero;
      const footer = POSE_PRESETS.footer;
      const pos = lerpVec3(hero.subjectPos, footer.subjectPos, blend);
      group.position.set(pos[0], pos[1] + Math.sin(elapsed * 0.7) * 0.015, pos[2]);
      orb.position.x = pointerX * 0.04;
      orb.position.y = 1.48 - pointerY * 0.03;
    },
    getFaceWorldPosition(out) {
      return out.set(0, 1.5, 0);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

function applyBonePose(
  primary: Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>,
  fingers: { bone: THREE.Bone; rest: THREE.Quaternion; isLeft: boolean; isThumb: boolean }[],
  hero: SceneKeyframe,
  footer: SceneKeyframe,
  blend: number,
  elapsed: number,
  pointerX: number,
  pointerY: number,
): void {
  const euler = new THREE.Euler();
  const delta = new THREE.Quaternion();

  for (const [slot, entry] of primary) {
    const a = hero.bones[slot] ?? [0, 0, 0];
    const b = footer.bones[slot] ?? a;
    const rot = lerpVec3(a, b, blend);

    if (slot === 'head') {
      rot[0] += pointerY * 0.08 + Math.sin(elapsed * 0.75) * 0.008;
      rot[1] += pointerX * 0.16;
    } else if (slot === 'neck') {
      rot[0] += pointerY * 0.03;
      rot[1] += pointerX * 0.06;
    } else if (slot === 'leftEye' || slot === 'rightEye') {
      rot[0] += pointerY * 0.05;
      rot[1] += pointerX * 0.11;
    } else if (slot === 'chest' || slot === 'spine') {
      rot[0] += Math.sin(elapsed * 1.15) * 0.008;
    }

    euler.set(rot[0], rot[1], rot[2], 'XYZ');
    delta.setFromEuler(euler);
    entry.bone.quaternion.copy(entry.rest).multiply(delta);
  }

  for (const f of fingers) {
    const curl = f.isThumb ? 0.14 : 0.22;
    const zSign = f.isLeft ? -1 : 1;
    euler.set(f.isThumb ? 0.06 : 0.0, 0.0, zSign * curl, 'XYZ');
    delta.setFromEuler(euler);
    f.bone.quaternion.copy(f.rest).multiply(delta);
  }
}

export async function loadSubjectRig(statusUrl = '/models/status.json'): Promise<SubjectRig> {
  let modelUrl: string | null = null;
  try {
    const res = await fetch(statusUrl, { cache: 'no-store' });
    if (res.ok) {
      const info = (await res.json()) as { modelUrl?: unknown };
      if (typeof info.modelUrl === 'string' && info.modelUrl.trim().length > 0) {
        modelUrl = info.modelUrl.trim();
      }
    }
  } catch {
    modelUrl = null;
  }

  if (!modelUrl) {
    return buildMinimalFallback();
  }

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(MeshoptDecoder);

  try {
    const gltf = await loader.loadAsync(modelUrl);
    dracoLoader.dispose();

    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Normalize Ashley so full height is 1.78m with feet grounded at y = 0.
    const normScale = 1.78 / Math.max(size.y, 0.001);
    model.scale.setScalar(normScale);
    model.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);

    const blinkMeshes: { mesh: THREE.Mesh; idx: number }[] = [];
    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        enhanceAnimePbrMaterial(m, obj);
      }
      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        const idx = obj.morphTargetDictionary.blink ?? 0;
        if (obj.morphTargetInfluences.length > idx) {
          blinkMeshes.push({ mesh: obj, idx });
        }
      }
    });

    const { primary, fingers } = mapBones(model);
    const headEntry = primary.get('head');
    const group = new THREE.Group();
    group.add(model);

    return {
      group,
      hasCharacter: true,
      update(elapsed, blend, pointerX, pointerY) {
        const hero = POSE_PRESETS.hero;
        const footer = POSE_PRESETS.footer;
        const pos = lerpVec3(hero.subjectPos, footer.subjectPos, blend);
        const scale = lerpScalar(hero.subjectScale, footer.subjectScale, blend);
        group.position.set(pos[0], pos[1], pos[2]);
        group.scale.setScalar(scale);
        group.rotation.y = lerpScalar(hero.subjectRotY, footer.subjectRotY, blend);

        applyBonePose(primary, fingers, hero, footer, blend, elapsed, pointerX, pointerY);

        // Gentle periodic blinking (~4.6s cycle, 0.16s close/open).
        let blinkWeight = 0;
        if (elapsed > 1.2) {
          const cycle = (elapsed - 1.2) % 4.6;
          if (cycle < 0.16) {
            blinkWeight = Math.sin((cycle / 0.16) * Math.PI);
          }
        }
        for (const entry of blinkMeshes) {
          if (entry.mesh.morphTargetInfluences) {
            entry.mesh.morphTargetInfluences[entry.idx] = blinkWeight;
          }
        }
      },
      getFaceWorldPosition(out) {
        group.updateMatrixWorld(true);
        if (headEntry) {
          headEntry.bone.getWorldPosition(out);
          out.y += 0.06;
          return out;
        }
        return out.set(0, 1.56, 0);
      },
      dispose() {
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of mats) mat.dispose();
          }
        });
      },
    };
  } catch (err) {
    dracoLoader.dispose();
    console.error('[maasp-stage] failed to load character model:', err);
    return buildMinimalFallback();
  }
}
