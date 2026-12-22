"""Shared PMX-to-GLB character assembly eliminating duplication across forms."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np

from .pmx import collect_weighted_morph
from .textures import (
    GlbBuilder,
    load_dx_normal_to_gl,
    load_emissive_premul,
    load_flame_rgba,
    load_mra_to_orm,
    load_resized_rgba,
    write_glb,
)
from .vrma import retarget_vrma_animation

SCALE = 0.08  # MMD ~8cm/unit -> glTF meters (~1.78m height)

__all__ = [
    "SCALE",
    "GlbBuilder",
    "assemble_character_glb",
    "load_dx_normal_to_gl",
    "load_emissive_premul",
    "load_flame_rgba",
    "load_mra_to_orm",
    "load_resized_rgba",
    "should_skip_coat_buttons",
]


def should_skip_coat_buttons(pmx: dict[str, Any]) -> bool:
    mats = pmx["materials"]
    indices = pmx["indices"]
    positions = pmx["positions"]
    if len(mats) <= 29:
        return True
    m29 = mats[29]
    verts29 = np.unique(indices[m29["start"] : m29["start"] + m29["count"]])
    ref_list = [
        indices[mats[mi]["start"] : mats[mi]["start"] + mats[mi]["count"]] for mi in range(14, 22)
    ]
    ref_verts = np.unique(np.concatenate(ref_list))
    ref_keys = {
        (round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3))
        for p in positions[ref_verts]
    }
    hits = sum(
        1
        for p in positions[verts29]
        if (round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3)) in ref_keys
    )
    ratio = hits / max(len(verts29), 1)
    print(f"[pmx] mat[29] overlap with [14..21]: {hits}/{len(verts29)} ({ratio:.1%})")
    return ratio >= 0.80


def assemble_character_glb(
    pmx: dict[str, Any],
    out_glb: Path,
    vrma_path: Path | None,
    *,
    vrma_clips: list[tuple[str, Path]] | None = None,
    keep_bones: dict[int, str],
    face_materials: set[int],
    skip_mats: set[int],
    bake_morphs: dict[int, float],
    morph_table: list[tuple[str, dict[int, float]]],
    pmx_mat_map_fn: Callable[[GlbBuilder], dict[int, int]],
    scene_name: str,
    root_name: str,
    skin_name: str,
    left_upper_arm_idx: int,
    left_lower_arm_idx: int,
    extra_meta: str = "",
    custom_remap_fn: Callable[[int, dict[str, Any]], int | None] | None = None,
    attach_fn: Callable[
        [GlbBuilder, list[dict[str, Any]], list[dict[str, Any]], dict[str, int], dict[int, list[int]]],
        str,
    ]
    | None = None,
) -> None:
    positions = pmx["positions"].copy()
    normals = pmx["normals"].copy()
    uvs = pmx["uvs"].copy()
    indices = pmx["indices"]
    bones = pmx["bones"]

    for morph_id, weight in bake_morphs.items():
        entry = pmx["vertex_morphs"].get(morph_id)
        if not entry:
            continue
        for vi, (dx, dy, dz) in entry[1]:
            positions[vi, 0] += dx * weight
            positions[vi, 1] += dy * weight
            positions[vi, 2] += dz * weight

    morph_specs = [
        (name, collect_weighted_morph(pmx["vertex_morphs"], weights)) for name, weights in morph_table
    ]

    # Flip Z axis from MMD left-handed space into glTF right-handed space.
    positions[:, 2] *= -1.0
    positions *= SCALE
    normals[:, 2] *= -1.0
    n_len = np.linalg.norm(normals, axis=1, keepdims=True)
    n_len[n_len < 1e-8] = 1.0
    normals /= n_len

    kept_set = set(keep_bones.keys())

    def nearest_kept_ancestor(bi: int) -> int:
        cur = bones[bi]["parent"]
        seen: set[int] = set()
        while cur >= 0 and cur not in seen:
            if cur in kept_set:
                return cur
            seen.add(cur)
            cur = bones[cur]["parent"]
        return 0

    kept_sorted = sorted(keep_bones.keys())
    pmx_to_joint = {pmx_id: j for j, pmx_id in enumerate(kept_sorted)}

    def remap_bone(bi: int) -> int:
        if bi in pmx_to_joint:
            return pmx_to_joint[bi]
        if custom_remap_fn is not None:
            mapped = custom_remap_fn(bi, bones[bi])
            if mapped is not None and mapped in pmx_to_joint:
                return pmx_to_joint[mapped]
        return pmx_to_joint[nearest_kept_ancestor(bi)]

    bone_remap = [remap_bone(bi) for bi in range(len(bones))]
    joint_world = [
        np.array(
            [bones[pid]["pos"][0] * SCALE, bones[pid]["pos"][1] * SCALE, -bones[pid]["pos"][2] * SCALE],
            dtype=np.float32,
        )
        for pid in kept_sorted
    ]
    joint_parent = [
        -1 if pid == 0 else pmx_to_joint[nearest_kept_ancestor(pid)] for pid in kept_sorted
    ]

    vcount = positions.shape[0]
    joints_arr = np.zeros((vcount, 4), dtype=np.uint16)
    weights_arr = np.zeros((vcount, 4), dtype=np.float32)
    for vi in range(vcount):
        merged: dict[int, float] = {}
        for bi, w in zip(pmx["bone_ids"][vi], pmx["bone_ws"][vi]):
            if w <= 1e-6 or bi < 0 or bi >= len(bones):
                continue
            j = bone_remap[bi]
            merged[j] = merged.get(j, 0.0) + w
        if not merged:
            joints_arr[vi, 0] = 0
            weights_arr[vi, 0] = 1.0
            continue
        top = sorted(merged.items(), key=lambda kv: kv[1], reverse=True)[:4]
        total = sum(w for _, w in top)
        for k, (j, w) in enumerate(top):
            joints_arr[vi, k] = j
            weights_arr[vi, k] = w / total

    gb = GlbBuilder()
    pmx_mat_map = pmx_mat_map_fn(gb)

    def build_morph_accessor(used: np.ndarray, deltas: dict[int, np.ndarray]) -> int:
        sub = np.zeros((used.shape[0], 3), dtype=np.float32)
        for local_i, global_vi in enumerate(used):
            d = deltas.get(int(global_vi))
            if d is not None:
                sub[local_i] = (d[0] * SCALE, d[1] * SCALE, -d[2] * SCALE)
        return gb.add_accessor(sub, 5126, "VEC3", target=34962, with_minmax=True)

    def build_group_primitives(mat_indices: list[int], with_morphs: bool) -> list[dict[str, Any]]:
        buckets: dict[int, list[np.ndarray]] = {}
        for mi in mat_indices:
            if mi in skip_mats or mi not in pmx_mat_map:
                continue
            mat_info = pmx["materials"][mi]
            if mat_info["count"] <= 0:
                continue
            tri = indices[mat_info["start"] : mat_info["start"] + mat_info["count"]].reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
            buckets.setdefault(pmx_mat_map[mi], []).append(tri)

        prims: list[dict[str, Any]] = []
        for gltf_mat, chunks in buckets.items():
            used, remapped = np.unique(np.concatenate(chunks), return_inverse=True)
            prim: dict[str, Any] = {
                "attributes": {
                    "POSITION": gb.add_accessor(positions[used].astype(np.float32), 5126, "VEC3", target=34962, with_minmax=True),
                    "NORMAL": gb.add_accessor(normals[used].astype(np.float32), 5126, "VEC3", target=34962),
                    "TEXCOORD_0": gb.add_accessor(uvs[used].astype(np.float32), 5126, "VEC2", target=34962),
                    "JOINTS_0": gb.add_accessor(joints_arr[used], 5123, "VEC4", target=34962),
                    "WEIGHTS_0": gb.add_accessor(weights_arr[used], 5126, "VEC4", target=34962),
                },
                "indices": gb.add_accessor(remapped.astype(np.uint32), 5125, "SCALAR", target=34963),
                "material": gltf_mat,
            }
            if with_morphs:
                prim["targets"] = [{"POSITION": build_morph_accessor(used, d)} for _, d in morph_specs]
            prims.append(prim)
        return prims

    face_prims = build_group_primitives(sorted(face_materials), with_morphs=True)
    body_mats = [m["index"] for m in pmx["materials"] if m["index"] not in face_materials]
    body_prims = build_group_primitives(body_mats, with_morphs=False)

    meshes: list[dict[str, Any]] = [
        {
            "name": "AshleyFace",
            "primitives": face_prims,
            "weights": [0.0] * len(morph_specs),
            "extras": {"targetNames": [name for name, _ in morph_specs]},
        },
        {"name": "AshleyBody", "primitives": body_prims},
    ]

    ibms = np.zeros((len(kept_sorted), 16), dtype=np.float32)
    for j, wpos in enumerate(joint_world):
        m = np.eye(4, dtype=np.float32)
        m[0, 3], m[1, 3], m[2, 3] = -wpos[0], -wpos[1], -wpos[2]
        ibms[j] = m.T.reshape(16)
    ibm_acc = gb.add_accessor(ibms, 5126, "MAT4")

    nodes: list[dict[str, Any]] = []
    children_map: dict[int, list[int]] = {}
    joint_name_to_node: dict[str, int] = {}
    joint_local_t: dict[str, np.ndarray] = {}

    for j, pmx_id in enumerate(kept_sorted):
        p = joint_parent[j]
        local_t = joint_world[j] - joint_world[p] if p >= 0 else joint_world[j]
        if p >= 0:
            children_map.setdefault(p, []).append(j)
        name = keep_bones[pmx_id]
        joint_name_to_node[name] = j
        joint_local_t[name] = local_t.copy()
        nodes.append({"name": name, "translation": [float(local_t[0]), float(local_t[1]), float(local_t[2])]})

    attach_meta = attach_fn(gb, meshes, nodes, joint_name_to_node, children_map) if attach_fn else ""
    for j, kids in children_map.items():
        nodes[j]["children"] = kids

    face_node_idx = len(nodes)
    nodes.append({"name": "AshleyFace", "mesh": 0, "skin": 0})
    body_node_idx = len(nodes)
    nodes.append({"name": "AshleyBody", "mesh": 1, "skin": 0})
    root_wrapper_idx = len(nodes)
    nodes.append({"name": root_name, "children": [0, face_node_idx, body_node_idx]})

    skins = [{"name": skin_name, "inverseBindMatrices": ibm_acc, "skeleton": 0, "joints": list(range(len(kept_sorted)))}]
    clips_to_embed: list[tuple[str, Path]] = []
    if vrma_clips:
        clips_to_embed.extend((name, p) for name, p in vrma_clips if p.exists())
    elif vrma_path and vrma_path.exists():
        clips_to_embed.append(("IdleLoop", vrma_path))
    animations = [
        retarget_vrma_animation(
            gb,
            clip_path,
            bones,
            joint_name_to_node,
            joint_local_t,
            SCALE,
            left_upper_arm_idx,
            left_lower_arm_idx,
            clip_name=clip_name,
        )
        for clip_name, clip_path in clips_to_embed
    ]
    morph_names = ",".join(name for name, _ in morph_specs)
    meta_parts = [p for p in [extra_meta, f"joints={len(kept_sorted)}", f"clips={len(animations)}", f"morphs={len(morph_specs)} ({morph_names})", attach_meta] if p]
    write_glb(out_glb, gb, nodes, meshes, skins, root_wrapper_idx, animations, scene_name, " | ".join(meta_parts))
