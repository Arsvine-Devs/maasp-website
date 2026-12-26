import * as THREE from 'three';
import type { LilToonMaterial } from '@mochiya/three-liltoon';
import {
  VRMSpringBoneCollider,
  VRMSpringBoneColliderGroup,
  VRMSpringBoneColliderShapeCapsule,
  VRMSpringBoneColliderShapeSphere,
  VRMSpringBoneJoint,
  VRMSpringBoneManager,
} from '@pixiv/three-vrm-springbone';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createSwordMount, type FingerEntry } from './armIk';
import { buildLilToonMaterial } from './liltoonMaterials';
import {
  type PlaceholderMap,
  resolveRigSelection,
  type RigSelection,
  type ScenePlaceholderUrls,
} from './rigManifest';
import {
  ALL_BONE_KEYS,
  createRigUpdater,
  MIXER_DRIVEN_KEYS,
  type MorphEntry,
  type RigPoseState,
} from './rigPose';
import type { BoneKey, CharacterForm } from './types';

export type { PlaceholderMap, RigPoseState, RigSelection, ScenePlaceholderUrls };
export { resolveRigSelection };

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

const FINGER_RE = /^(left|right)(Index|Middle|Pinky|Ring|Thumb)(\d)$/;

// @pixiv/three-vrm-springbone@3.7.0 still declares Three.js r186's void updateWorldMatrix(a, b);
// align with Three.js r188's 3-arg boolean contract without type assertions.
class RigSpringBoneCollider extends VRMSpringBoneCollider {
  override updateWorldMatrix(
    updateParents = false,
    updateChildren = false,
    force = false,
  ): boolean {
    if (force) {
      this.matrixWorldNeedsUpdate = true;
    }
    super.updateWorldMatrix(updateParents, updateChildren);
    return true;
  }
}

function makeCapsuleCollider(
  bone: THREE.Bone | undefined,
  child: THREE.Bone | undefined,
  radius: number,
  fallbackTail: THREE.Vector3,
  offset?: THREE.Vector3,
): VRMSpringBoneCollider | null {
  if (!bone) return null;
  const tail = child ? child.position.clone() : fallbackTail.clone();
  const shape = new VRMSpringBoneColliderShapeCapsule({
    radius,
    offset: offset ? offset.clone() : new THREE.Vector3(0, 0, 0),
    tail,
  });
  const col = new RigSpringBoneCollider(shape);
  bone.add(col);
  return col;
}

function makeSphereCollider(
  bone: THREE.Bone | undefined,
  radius: number,
  offset: THREE.Vector3,
): VRMSpringBoneCollider | null {
  if (!bone) return null;
  const shape = new VRMSpringBoneColliderShapeSphere({ radius, offset: offset.clone() });
  const col = new RigSpringBoneCollider(shape);
  bone.add(col);
  return col;
}

function setupSpringBones(
  root: THREE.Object3D,
  boneMap: Map<BoneKey, { bone: THREE.Bone; rest: THREE.Quaternion }>,
  normScale: number,
): {
  manager: VRMSpringBoneManager;
  hairJoints: VRMSpringBoneJoint[];
  skirtJoints: VRMSpringBoneJoint[];
} {
  const manager = new VRMSpringBoneManager();
  const hairJoints: VRMSpringBoneJoint[] = [];
  const skirtJoints: VRMSpringBoneJoint[] = [];
  const springNodes: THREE.Object3D[] = [];
  const invS = 1 / Math.max(normScale, 0.001);

  const upperColliders: VRMSpringBoneCollider[] = [];
  // Keep every hair collider strictly inside the rest-pose minimum clearance so hair/ribbons never pop outward.
  const headCol = makeSphereCollider(
    boneMap.get('head')?.bone,
    0.052 * invS,
    new THREE.Vector3(0, 0.06 * invS, 0.01 * invS),
  );
  const chestCol = makeCapsuleCollider(
    boneMap.get('chest')?.bone,
    boneMap.get('neck')?.bone,
    0.075 * invS,
    new THREE.Vector3(0, 0.16 * invS, 0),
    new THREE.Vector3(0, 0.02 * invS, 0.01 * invS),
  );
  const spineCol = makeSphereCollider(
    boneMap.get('spine')?.bone,
    0.068 * invS,
    new THREE.Vector3(0, 0.04 * invS, 0),
  );
  for (const c of [headCol, chestCol, spineCol]) {
    if (c) upperColliders.push(c);
  }
  const upperGroup: VRMSpringBoneColliderGroup = {
    name: 'upperBody',
    colliders: upperColliders,
  };

  const lowerColliders: VRMSpringBoneCollider[] = [];
  const hipsCol = makeSphereCollider(
    boneMap.get('hips')?.bone,
    0.055 * invS,
    new THREE.Vector3(0, -0.02 * invS, 0),
  );
  const lThighCol = makeCapsuleCollider(
    boneMap.get('leftThigh')?.bone,
    boneMap.get('leftKnee')?.bone,
    0.062 * invS,
    new THREE.Vector3(0, -0.44 * invS, 0),
  );
  const rThighCol = makeCapsuleCollider(
    boneMap.get('rightThigh')?.bone,
    boneMap.get('rightKnee')?.bone,
    0.062 * invS,
    new THREE.Vector3(0, -0.44 * invS, 0),
  );
  const lKneeCol = makeCapsuleCollider(
    boneMap.get('leftKnee')?.bone,
    boneMap.get('leftAnkle')?.bone,
    0.048 * invS,
    new THREE.Vector3(0, -0.46 * invS, 0),
  );
  const rKneeCol = makeCapsuleCollider(
    boneMap.get('rightKnee')?.bone,
    boneMap.get('rightAnkle')?.bone,
    0.048 * invS,
    new THREE.Vector3(0, -0.46 * invS, 0),
  );
  for (const c of [hipsCol, lThighCol, rThighCol, lKneeCol, rKneeCol]) {
    if (c) lowerColliders.push(c);
  }
  const lowerGroup: VRMSpringBoneColliderGroup = {
    name: 'lowerBody',
    colliders: lowerColliders,
  };

  root.traverse((obj) => {
    if (obj.name.startsWith('spring_')) springNodes.push(obj);
  });

  for (const node of springNodes) {
    let child = node.children.find((c) => c.name.startsWith('spring_')) ?? null;
    if (!child) {
      // VRMSpringBoneJoint requires a tail Object3D to compute rest direction and length.
      const tail = new THREE.Object3D();
      tail.name = `${node.name}_tail`;
      tail.position.set(0, -0.09 * invS, 0);
      node.add(tail);
      child = tail;
    }

    const isSkirt = node.name.startsWith('spring_skirt_');
    const isRibbon = node.name.includes('ribbon') || node.name.includes('bow');
    const isBang = node.name.includes('bang') || node.name.includes('top');
    const isEarring = node.name.includes('earring');
    // Bangs, collar ribbons, and earrings rest tightly on the body surface and must not be repelled by torso colliders.
    const colliderGroups = isSkirt
      ? [lowerGroup]
      : isRibbon || isBang || isEarring
        ? []
        : [upperGroup];
    const joint = new VRMSpringBoneJoint(
      node,
      child,
      {
        hitRadius: (isSkirt ? 0.018 : 0.01) * invS,
        stiffness: isSkirt ? 0.58 : isBang || isRibbon || isEarring ? 0.96 : 0.8,
        dragForce: isSkirt ? 0.36 : isRibbon || isBang ? 0.54 : 0.48,
        gravityPower: isSkirt ? 0.42 : isBang || isRibbon ? 0.14 : 0.26,
        gravityDir: new THREE.Vector3(0, -1, 0),
      },
      colliderGroups,
    );
    manager.addJoint(joint);
    if (isSkirt) skirtJoints.push(joint);
    else hairJoints.push(joint);
  }

  manager.setInitState();
  return { manager, hairJoints, skirtJoints };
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

export async function loadSubjectRigFromSelection(selection: RigSelection): Promise<SubjectRig> {
  const { form, modelUrl } = selection;
  if (!modelUrl) return buildMinimalFallback(form);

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

    // Measure body height excluding emberSword so the greatsword never inflates normalization.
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
    model.position.set(0, 0, 0);
    model.updateMatrixWorld(true);

    // Center XZ pivot directly on hips so Ember's hair/sword bounds never shift rotation axis.
    const hipsNode = model.getObjectByName('hips');
    let pivotX = center.x * normScale;
    let pivotZ = center.z * normScale;
    if (hipsNode) {
      const hipsWorld = new THREE.Vector3();
      hipsNode.getWorldPosition(hipsWorld);
      pivotX = hipsWorld.x;
      pivotZ = hipsWorld.z;
    }
    model.position.set(-pivotX, -box.min.y * normScale, -pivotZ);
    model.updateMatrixWorld(true);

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

    // Capture spring-bone init state in clean rest bind pose BEFORE advancing AnimationMixer.
    model.updateMatrixWorld(true);
    const {
      manager: springManager,
      hairJoints: hairSpringJoints,
      skirtJoints: skirtSpringJoints,
    } = setupSpringBones(model, boneMap, normScale);

    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of gltf.animations) {
      const action = mixer.clipAction(clip);
      action.timeScale = 0.9;
      actions.set(clip.name, action);
    }
    const defaultAction = actions.get('IdleLoop') ?? actions.values().next().value ?? null;
    if (defaultAction) {
      defaultAction.play();
      mixer.update(0.35);
    }

    const savedMixerQ = new Map<THREE.Bone, THREE.Quaternion>();
    for (const key of MIXER_DRIVEN_KEYS) {
      const entry = boneMap.get(key);
      if (entry) savedMixerQ.set(entry.bone, entry.bone.quaternion.clone());
    }
    for (const f of fingers) {
      savedMixerQ.set(f.bone, f.bone.quaternion.clone());
    }
    const headBone = boneMap.get('head')?.bone ?? null;
    const rawSword = model.getObjectByName('emberSword') ?? null;
    const swordMount = rawSword ? createSwordMount(rawSword) : null;

    const group = new THREE.Group();
    group.add(model);

    const update = createRigUpdater({
      group,
      model,
      form,
      mixer,
      actions,
      initialClipName: defaultAction ? defaultAction.getClip().name : null,
      boneMap,
      savedMixerQ,
      springManager,
      hairSpringJoints,
      skirtSpringJoints,
      swordMount,
      fingers,
      morphMeshes,
      glowMats,
      flameMats,
    });

    return {
      group,
      hasCharacter: true,
      form,
      update,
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
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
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
