#!/usr/bin/env python3
"""Convert ashley.pmx + UE5 PBR maps into a compact, web-ready glTF 2.0 binary (.glb).

Usage:
    uv run --with pillow,numpy python scripts/convert-ashley.py <ashley_dir> <out_raw_glb>
"""

from __future__ import annotations

import io
import json
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCALE = 0.08  # MMD ~8cm/unit -> glTF meters (~1.78m height)

# Keep a clean ~54-bone humanoid + finger skeleton with standardized English names.
KEEP_BONES: dict[int, str] = {
    0: "root",
    12: "hips",
    13: "lowerBody",
    14: "spine",
    15: "spine1",
    16: "chest",
    17: "neck",
    18: "head",
    20: "leftEye",
    22: "rightEye",
    25: "leftShoulder",
    29: "leftUpperArm",
    34: "leftLowerArm",
    40: "leftHand",
    58: "rightShoulder",
    62: "rightUpperArm",
    67: "rightLowerArm",
    73: "rightHand",
    49: "leftThigh",
    51: "leftKnee",
    54: "leftAnkle",
    82: "rightThigh",
    84: "rightKnee",
    87: "rightAnkle",
    # Left fingers
    105: "leftIndex1",
    106: "leftIndex2",
    107: "leftIndex3",
    109: "leftMiddle1",
    110: "leftMiddle2",
    111: "leftMiddle3",
    113: "leftPinky1",
    114: "leftPinky2",
    115: "leftPinky3",
    117: "leftRing1",
    118: "leftRing2",
    119: "leftRing3",
    121: "leftThumb0",
    122: "leftThumb1",
    123: "leftThumb2",
    # Right fingers
    125: "rightIndex1",
    126: "rightIndex2",
    127: "rightIndex3",
    129: "rightMiddle1",
    130: "rightMiddle2",
    131: "rightMiddle3",
    133: "rightPinky1",
    134: "rightPinky2",
    135: "rightPinky3",
    137: "rightRing1",
    138: "rightRing2",
    139: "rightRing3",
    141: "rightThumb0",
    142: "rightThumb1",
    143: "rightThumb2",
}

# Skip duplicate MMD additive sphere-map shells that cause Z-fighting.
SKIP_MATERIALS = {25, 30, 31, 32, 33, 34}
FACE_MATERIALS = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 35}

# Subtle composed neutral expression baked into base vertex positions.
BAKE_MORPHS: dict[int, float] = {
    74: 0.28,  # Mouth_Smily01_L
    75: 0.28,  # Mouth_Smily01_R
    1: 0.15,   # Brow_Relax_L
    2: 0.15,   # Brow_Relax_R
}
BLINK_MORPHS = (31, 32)  # Eye_Close01_L, Eye_Close01_R


def read_text(data: bytes, off: int, enc: str) -> tuple[str, int]:
    length = struct.unpack_from("<i", data, off)[0]
    off += 4
    return data[off : off + length].decode(enc, errors="replace"), off + length


def read_idx(data: bytes, off: int, sz: int, unsigned: bool = False) -> tuple[int, int]:
    fmt = {
        1: "<B" if unsigned else "<b",
        2: "<H" if unsigned else "<h",
        4: "<I" if unsigned else "<i",
    }[sz]
    return struct.unpack_from(fmt, data, off)[0], off + sz


def parse_pmx(path: Path) -> dict[str, Any]:
    data = path.read_bytes()
    off = 0
    sig = data[0:4]
    if sig != b"PMX ":
        raise ValueError(f"Not a PMX file: {path}")
    off = 4
    ver = struct.unpack_from("<f", data, off)[0]
    off += 4
    gcount = data[off]
    off += 1
    g = list(data[off : off + gcount])
    off += gcount
    enc = "utf-16-le" if g[0] == 0 else "utf-8"
    add_uv, v_sz, t_sz, m_sz, b_sz, mo_sz, r_sz = g[1:8]

    for _ in range(4):
        _, off = read_text(data, off, enc)

    vcount = struct.unpack_from("<i", data, off)[0]
    off += 4
    positions = np.zeros((vcount, 3), dtype=np.float32)
    normals = np.zeros((vcount, 3), dtype=np.float32)
    uvs = np.zeros((vcount, 2), dtype=np.float32)
    bone_ids: list[list[int]] = []
    bone_ws: list[list[float]] = []

    for i in range(vcount):
        x, y, z, nx, ny, nz, u, v = struct.unpack_from("<8f", data, off)
        off += 32
        positions[i] = (x, y, z)
        normals[i] = (nx, ny, nz)
        uvs[i] = (u, v)
        off += 16 * add_uv
        wt = data[off]
        off += 1
        if wt == 0:
            b0, off = read_idx(data, off, b_sz)
            bone_ids.append([b0])
            bone_ws.append([1.0])
        elif wt == 1:
            b0, off = read_idx(data, off, b_sz)
            b1, off = read_idx(data, off, b_sz)
            w0 = struct.unpack_from("<f", data, off)[0]
            off += 4
            bone_ids.append([b0, b1])
            bone_ws.append([w0, 1.0 - w0])
        elif wt in (2, 4):
            bs = []
            for _ in range(4):
                bi, off = read_idx(data, off, b_sz)
                bs.append(bi)
            ws = list(struct.unpack_from("<4f", data, off))
            off += 16
            bone_ids.append(bs)
            bone_ws.append(ws)
        elif wt == 3:
            b0, off = read_idx(data, off, b_sz)
            b1, off = read_idx(data, off, b_sz)
            w0 = struct.unpack_from("<f", data, off)[0]
            off += 4 + 36
            bone_ids.append([b0, b1])
            bone_ws.append([w0, 1.0 - w0])
        else:
            raise ValueError(f"Unsupported PMX weight type {wt}")
        off += 4  # edge scale

    icount = struct.unpack_from("<i", data, off)[0]
    off += 4
    indices = np.zeros(icount, dtype=np.uint32)
    idx_fmt = {1: "<B", 2: "<H", 4: "<I"}[v_sz]
    for i in range(icount):
        indices[i] = struct.unpack_from(idx_fmt, data, off)[0]
        off += v_sz

    tcount = struct.unpack_from("<i", data, off)[0]
    off += 4
    textures: list[str] = []
    for _ in range(tcount):
        t, off = read_text(data, off, enc)
        textures.append(t)

    mcount = struct.unpack_from("<i", data, off)[0]
    off += 4
    materials: list[dict[str, Any]] = []
    cursor = 0
    for mi in range(mcount):
        mn_jp, off = read_text(data, off, enc)
        _, off = read_text(data, off, enc)
        diff = struct.unpack_from("<4f", data, off)
        off += 16
        off += 12 + 4 + 12  # spec, spec_power, ambient
        flags = data[off]
        off += 1
        off += 16 + 4  # edge color, edge size
        t_idx, off = read_idx(data, off, t_sz)
        _, off = read_idx(data, off, t_sz)
        off += 1  # sphere mode
        tf = data[off]
        off += 1
        if tf == 0:
            _, off = read_idx(data, off, t_sz)
        else:
            off += 1
        _, off = read_text(data, off, enc)
        face_v = struct.unpack_from("<i", data, off)[0]
        off += 4
        materials.append(
            {
                "index": mi,
                "name": mn_jp,
                "diffuse": diff,
                "flags": flags,
                "tex_idx": t_idx,
                "start": cursor,
                "count": face_v,
            }
        )
        cursor += face_v

    bcount = struct.unpack_from("<i", data, off)[0]
    off += 4
    bones: list[dict[str, Any]] = []
    for bi in range(bcount):
        bn_jp, off = read_text(data, off, enc)
        _, off = read_text(data, off, enc)
        pos = struct.unpack_from("<3f", data, off)
        off += 12
        parent, off = read_idx(data, off, b_sz)
        off += 4  # transform layer
        bflag = struct.unpack_from("<H", data, off)[0]
        off += 2
        if bflag & 0x0001:
            _, off = read_idx(data, off, b_sz)
        else:
            off += 12
        if (bflag & 0x0100) or (bflag & 0x0200):
            _, off = read_idx(data, off, b_sz)
            off += 4
        if bflag & 0x0400:
            off += 12
        if bflag & 0x0800:
            off += 24
        if bflag & 0x2000:
            off += 4
        if bflag & 0x0020:
            _, off = read_idx(data, off, b_sz)
            off += 8
            lk = struct.unpack_from("<i", data, off)[0]
            off += 4
            for _ in range(lk):
                _, off = read_idx(data, off, b_sz)
                off += 25 if data[off] else 1
        bones.append({"index": bi, "name": bn_jp, "pos": pos, "parent": parent})

    mocount = struct.unpack_from("<i", data, off)[0]
    off += 4
    vertex_morphs: dict[int, tuple[str, list[tuple[int, tuple[float, float, float]]]]] = {}
    for mi in range(mocount):
        mon_jp, off = read_text(data, off, enc)
        _, off = read_text(data, off, enc)
        _panel = data[off]
        mtype = data[off + 1]
        off += 2
        cnt = struct.unpack_from("<i", data, off)[0]
        off += 4
        if mtype == 0:
            off += cnt * (mo_sz + 4)
        elif mtype == 1:
            deltas: list[tuple[int, tuple[float, float, float]]] = []
            for _ in range(cnt):
                vi, off = read_idx(data, off, v_sz, unsigned=True)
                dx, dy, dz = struct.unpack_from("<3f", data, off)
                off += 12
                deltas.append((vi, (dx, dy, dz)))
            vertex_morphs[mi] = (mon_jp, deltas)
        elif mtype == 2:
            off += cnt * (b_sz + 28)
        elif mtype in (3, 4, 5, 6, 7):
            off += cnt * (v_sz + 16)
        elif mtype == 8:
            off += cnt * (m_sz + 1 + 16 + 12 + 4 + 12 + 16 + 4 + 16 + 16 + 16)
        elif mtype == 9:
            off += cnt * (mo_sz + 4)
        elif mtype == 10:
            off += cnt * (r_sz + 1 + 12 + 12)

    print(
        f"[pmx] v{ver:.1f} verts={vcount} tris={icount // 3} mats={mcount} "
        f"bones={bcount} vertex_morphs={len(vertex_morphs)}"
    )
    return {
        "positions": positions,
        "normals": normals,
        "uvs": uvs,
        "bone_ids": bone_ids,
        "bone_ws": bone_ws,
        "indices": indices,
        "textures": textures,
        "materials": materials,
        "bones": bones,
        "vertex_morphs": vertex_morphs,
    }


def encode_png(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def load_resized_rgba(path: Path, max_size: int, keep_alpha: bool) -> bytes:
    im = Image.open(path).convert("RGBA" if keep_alpha else "RGB")
    if max(im.size) > max_size:
        im = im.resize((max_size, max_size), Image.Resampling.LANCZOS)
    return encode_png(im)


def load_dx_normal_to_gl(path: Path, size: int) -> bytes:
    """Convert UE5 DirectX tangent-space normal (-Y) to glTF OpenGL normal (+Y)."""
    im = Image.open(path).convert("RGB")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.uint8).copy()
    arr[:, :, 1] = 255 - arr[:, :, 1]
    return encode_png(Image.fromarray(arr, mode="RGB"))


def load_mra_to_orm(path: Path, size: int) -> bytes:
    """Swizzle UE5 MRA (R=Metallic, G=Roughness, B=AO) -> glTF ORM (R=AO, G=Roughness, B=Metallic)."""
    im = Image.open(path).convert("RGB")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.uint8)
    orm = np.stack([arr[:, :, 2], arr[:, :, 1], arr[:, :, 0]], axis=-1)
    return encode_png(Image.fromarray(orm, mode="RGB"))


class GlbBuilder:
    def __init__(self) -> None:
        self.bin = bytearray()
        self.buffer_views: list[dict[str, Any]] = []
        self.accessors: list[dict[str, Any]] = []
        self.images: list[dict[str, Any]] = []
        self.textures: list[dict[str, Any]] = []
        self.materials: list[dict[str, Any]] = []
        self.samplers = [
            {
                "magFilter": 9729,  # LINEAR
                "minFilter": 9987,  # LINEAR_MIPMAP_LINEAR
                "wrapS": 10497,     # REPEAT
                "wrapT": 10497,
            }
        ]

    def _align4(self) -> None:
        rem = len(self.bin) % 4
        if rem:
            self.bin.extend(b"\x00" * (4 - rem))

    def add_bytes(self, raw: bytes, target: int | None = None) -> int:
        self._align4()
        offset = len(self.bin)
        self.bin.extend(raw)
        bv: dict[str, Any] = {
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(raw),
        }
        if target is not None:
            bv["target"] = target
        idx = len(self.buffer_views)
        self.buffer_views.append(bv)
        return idx

    def add_accessor(
        self,
        arr: np.ndarray,
        component_type: int,
        acc_type: str,
        target: int | None = None,
        with_minmax: bool = False,
    ) -> int:
        bv = self.add_bytes(arr.tobytes(), target=target)
        acc: dict[str, Any] = {
            "bufferView": bv,
            "componentType": component_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if with_minmax:
            if arr.ndim == 1:
                acc["min"] = [float(arr.min())]
                acc["max"] = [float(arr.max())]
            else:
                acc["min"] = [float(x) for x in arr.min(axis=0)]
                acc["max"] = [float(x) for x in arr.max(axis=0)]
        idx = len(self.accessors)
        self.accessors.append(acc)
        return idx

    def add_texture_png(self, png_bytes: bytes, name: str) -> int:
        bv = self.add_bytes(png_bytes)
        img_idx = len(self.images)
        self.images.append({"bufferView": bv, "mimeType": "image/png", "name": name})
        tex_idx = len(self.textures)
        self.textures.append({"source": img_idx, "sampler": 0, "name": name})
        return tex_idx

    def add_material(self, mat: dict[str, Any]) -> int:
        idx = len(self.materials)
        self.materials.append(mat)
        return idx


def should_skip_coat_buttons(pmx: dict[str, Any]) -> bool:
    """Skip [29] 外套纽扣 if >=80% of its vertices coincide with [14..21]."""
    mats = pmx["materials"]
    indices = pmx["indices"]
    positions = pmx["positions"]
    if len(mats) <= 29:
        return True
    m29 = mats[29]
    verts29 = np.unique(indices[m29["start"] : m29["start"] + m29["count"]])
    ref_list = []
    for mi in range(14, 22):
        mm = mats[mi]
        ref_list.append(indices[mm["start"] : mm["start"] + mm["count"]])
    ref_verts = np.unique(np.concatenate(ref_list))
    # Quantize to 1e-3 grid for fast exact-ish coincidence test
    ref_keys = {
        (round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3))
        for p in positions[ref_verts]
    }
    hits = 0
    for p in positions[verts29]:
        key = (round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3))
        if key in ref_keys:
            hits += 1
    ratio = hits / max(len(verts29), 1)
    print(f"[pmx] mat[29] 外套纽扣 overlap with [14..21]: {hits}/{len(verts29)} ({ratio:.1%})")
    return ratio >= 0.80


def build_glb(ashley_dir: Path, out_glb: Path) -> None:
    pmx = parse_pmx(ashley_dir / "ashley.pmx")
    skip_mats = set(SKIP_MATERIALS)
    if should_skip_coat_buttons(pmx):
        skip_mats.add(29)

    positions = pmx["positions"].copy()
    normals = pmx["normals"].copy()
    uvs = pmx["uvs"].copy()
    indices = pmx["indices"]
    bones = pmx["bones"]

    # 1. Bake subtle calm neutral expression directly into positions (MMD space).
    for morph_id, weight in BAKE_MORPHS.items():
        entry = pmx["vertex_morphs"].get(morph_id)
        if not entry:
            continue
        for vi, (dx, dy, dz) in entry[1]:
            positions[vi, 0] += dx * weight
            positions[vi, 1] += dy * weight
            positions[vi, 2] += dz * weight

    # 2. Collect combined blink morph deltas (MMD space).
    blink_deltas: dict[int, np.ndarray] = {}
    for morph_id in BLINK_MORPHS:
        entry = pmx["vertex_morphs"].get(morph_id)
        if not entry:
            continue
        for vi, (dx, dy, dz) in entry[1]:
            acc = blink_deltas.get(vi)
            if acc is None:
                blink_deltas[vi] = np.array([dx, dy, dz], dtype=np.float32)
            else:
                acc[0] += dx
                acc[1] += dy
                acc[2] += dz

    # 3. Coordinate conversion: MMD LH (facing -Z) -> glTF RH (facing +Z), scaled to meters.
    positions[:, 2] *= -1.0
    positions *= SCALE
    normals[:, 2] *= -1.0
    # Re-normalize normals safely
    n_len = np.linalg.norm(normals, axis=1, keepdims=True)
    n_len[n_len < 1e-8] = 1.0
    normals /= n_len

    # 4. Build collapsed joint table in strict parent-before-child topological order.
    kept_set = set(KEEP_BONES.keys())

    def nearest_kept_ancestor(bi: int) -> int:
        cur = bones[bi]["parent"]
        seen: set[int] = set()
        while cur >= 0 and cur not in seen:
            if cur in kept_set:
                return cur
            seen.add(cur)
            cur = bones[cur]["parent"]
        return 0

    kept_sorted = sorted(KEEP_BONES.keys())
    pmx_to_joint: dict[int, int] = {pmx_id: j for j, pmx_id in enumerate(kept_sorted)}
    # Fast remap cache for all 1,435 bones
    bone_remap: list[int] = []
    for bi in range(len(bones)):
        if bi in pmx_to_joint:
            bone_remap.append(pmx_to_joint[bi])
        else:
            bone_remap.append(pmx_to_joint[nearest_kept_ancestor(bi)])

    # Compute world positions of kept joints in glTF space
    joint_world: list[np.ndarray] = []
    for pmx_id in kept_sorted:
        px, py, pz = bones[pmx_id]["pos"]
        joint_world.append(np.array([px * SCALE, py * SCALE, -pz * SCALE], dtype=np.float32))

    joint_parent: list[int] = []
    for pmx_id in kept_sorted:
        if pmx_id == 0:
            joint_parent.append(-1)
        else:
            anc = nearest_kept_ancestor(pmx_id)
            joint_parent.append(pmx_to_joint[anc])

    # Precompute remapped JOINTS_0 (uint16) and WEIGHTS_0 (float32) for every vertex.
    vcount = positions.shape[0]
    joints_arr = np.zeros((vcount, 4), dtype=np.uint16)
    weights_arr = np.zeros((vcount, 4), dtype=np.float32)
    b_ids_list = pmx["bone_ids"]
    b_ws_list = pmx["bone_ws"]

    for vi in range(vcount):
        merged: dict[int, float] = {}
        for bi, w in zip(b_ids_list[vi], b_ws_list[vi]):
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

    # 5. Build glTF textures & materials.
    gb = GlbBuilder()
    tex_dir = ashley_dir / "tex"
    extra_dir = ashley_dir / "其他"

    t_face = gb.add_texture_png(load_resized_rgba(tex_dir / "颜.png", 1024, False), "face_base")
    t_skin = gb.add_texture_png(load_resized_rgba(tex_dir / "体.png", 512, False), "skin_base")
    t_iris = gb.add_texture_png(load_resized_rgba(tex_dir / "目.png", 1024, True), "iris_base")
    t_eyeshadow = gb.add_texture_png(
        load_resized_rgba(tex_dir / "目影.png", 256, True), "eyeshadow_base"
    )
    t_eyelight = gb.add_texture_png(
        load_resized_rgba(tex_dir / "目光.png", 512, True), "eyelight_base"
    )
    t_hair = gb.add_texture_png(load_resized_rgba(tex_dir / "发.png", 1024, False), "hair_base")
    t_hair_n = gb.add_texture_png(
        load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Hair01_A_N.png", 512), "hair_normal"
    )
    t_hat = gb.add_texture_png(load_resized_rgba(tex_dir / "帽.png", 1024, False), "hat_base")
    t_hat_orm = gb.add_texture_png(
        load_mra_to_orm(extra_dir / "T_AshleyWorld_Hat01_A_MRA.png", 512), "hat_orm"
    )
    t_hat_n = gb.add_texture_png(
        load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Hat01_A_N.png", 512), "hat_normal"
    )
    t_coat_a = gb.add_texture_png(load_resized_rgba(tex_dir / "衣.png", 1024, False), "coat_a_base")
    t_coat_a_orm = gb.add_texture_png(
        load_mra_to_orm(extra_dir / "T_AshleyWorld_Body01_A_MRA.png", 512), "coat_a_orm"
    )
    t_coat_a_n = gb.add_texture_png(
        load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Body01_A_N.png", 512), "coat_a_normal"
    )
    t_coat_b = gb.add_texture_png(load_resized_rgba(tex_dir / "衣2.png", 1024, True), "coat_b_base")
    t_coat_b_orm = gb.add_texture_png(
        load_mra_to_orm(extra_dir / "T_AshleyWorld_Body01_B_MRA.png", 512), "coat_b_orm"
    )
    t_coat_b_n = gb.add_texture_png(
        load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Body01_B_N.png", 512), "coat_b_normal"
    )

    m_face = gb.add_material(
        {
            "name": "mat_face",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_face},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.88,
            },
        }
    )
    m_skin = gb.add_material(
        {
            "name": "mat_skin",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_skin},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.88,
            },
        }
    )
    m_brows = gb.add_material(
        {
            "name": "mat_brows",
            "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_face},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.85,
            },
        }
    )
    m_sclera = gb.add_material(
        {
            "name": "mat_sclera",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_face},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.55,
            },
        }
    )
    m_iris = gb.add_material(
        {
            "name": "mat_iris",
            "alphaMode": "MASK",
            "alphaCutoff": 0.5,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_iris},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.25,
            },
        }
    )
    m_eyeshadow = gb.add_material(
        {
            "name": "mat_eyeshadow",
            "alphaMode": "BLEND",
            "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_eyeshadow},
                "baseColorFactor": [1.0, 1.0, 1.0, 0.55],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.65,
            },
        }
    )
    m_eyelight = gb.add_material(
        {
            "name": "mat_eyelight",
            "alphaMode": "BLEND",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_eyelight},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.1,
            },
        }
    )
    m_mouth = gb.add_material(
        {
            "name": "mat_mouth",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_face},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.55,
            },
        }
    )
    m_hair = gb.add_material(
        {
            "name": "mat_hair",
            "doubleSided": True,
            "normalTexture": {"index": t_hair_n, "scale": 0.5},
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_hair},
                "metallicFactor": 0.05,
                "roughnessFactor": 0.48,
            },
        }
    )
    m_hat = gb.add_material(
        {
            "name": "mat_hat",
            "doubleSided": True,
            "normalTexture": {"index": t_hat_n, "scale": 0.7},
            "occlusionTexture": {"index": t_hat_orm, "strength": 0.8},
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_hat},
                "metallicRoughnessTexture": {"index": t_hat_orm},
                "metallicFactor": 1.0,
                "roughnessFactor": 1.0,
            },
        }
    )
    m_coat_a = gb.add_material(
        {
            "name": "mat_coat_a",
            "doubleSided": True,
            "normalTexture": {"index": t_coat_a_n, "scale": 0.75},
            "occlusionTexture": {"index": t_coat_a_orm, "strength": 0.8},
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_coat_a},
                "metallicRoughnessTexture": {"index": t_coat_a_orm},
                "metallicFactor": 1.0,
                "roughnessFactor": 1.0,
            },
        }
    )
    m_coat_b = gb.add_material(
        {
            "name": "mat_coat_b",
            "doubleSided": True,
            "normalTexture": {"index": t_coat_b_n, "scale": 0.75},
            "occlusionTexture": {"index": t_coat_b_orm, "strength": 0.8},
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_coat_b},
                "metallicRoughnessTexture": {"index": t_coat_b_orm},
                "metallicFactor": 1.0,
                "roughnessFactor": 1.0,
            },
        }
    )
    m_coat_b_alpha = gb.add_material(
        {
            "name": "mat_coat_b_alpha",
            "alphaMode": "MASK",
            "alphaCutoff": 0.45,
            "doubleSided": True,
            "normalTexture": {"index": t_coat_b_n, "scale": 0.75},
            "occlusionTexture": {"index": t_coat_b_orm, "strength": 0.8},
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": t_coat_b},
                "metallicRoughnessTexture": {"index": t_coat_b_orm},
                "metallicFactor": 1.0,
                "roughnessFactor": 1.0,
            },
        }
    )

    pmx_mat_map: dict[int, int] = {
        0: m_face,
        1: m_skin,
        2: m_skin,
        3: m_brows,
        4: m_sclera,
        5: m_iris,
        6: m_eyeshadow,
        7: m_eyelight,
        8: m_mouth,
        9: m_mouth,
        10: m_mouth,
        11: m_hair,
        12: m_hair,
        13: m_hat,
        14: m_coat_a,
        15: m_coat_b,
        16: m_coat_b,
        17: m_coat_b,
        18: m_coat_b,
        19: m_coat_b,
        20: m_coat_b,
        21: m_coat_b,
        22: m_coat_b_alpha,
        23: m_coat_b_alpha,
        24: m_coat_b,
        26: m_coat_b,
        27: m_coat_b,
        28: m_coat_b,
        29: m_coat_b,
        35: m_eyeshadow,
    }

    def build_group_primitives(
        mat_indices: list[int], include_blink: bool
    ) -> list[dict[str, Any]]:
        # Group PMX materials sharing the same glTF material into compact primitives.
        buckets: dict[int, list[np.ndarray]] = {}
        for mi in mat_indices:
            if mi in skip_mats or mi not in pmx_mat_map:
                continue
            mat_info = pmx["materials"][mi]
            if mat_info["count"] <= 0:
                continue
            raw_idx = indices[mat_info["start"] : mat_info["start"] + mat_info["count"]]
            # Reverse triangle winding (i0, i1, i2) -> (i0, i2, i1) after Z flip.
            tri = raw_idx.reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
            gltf_mat = pmx_mat_map[mi]
            buckets.setdefault(gltf_mat, []).append(tri)

        prims: list[dict[str, Any]] = []
        for gltf_mat, chunks in buckets.items():
            full_idx = np.concatenate(chunks)
            used, remapped = np.unique(full_idx, return_inverse=True)
            remapped = remapped.astype(np.uint32)

            sub_pos = positions[used].astype(np.float32)
            sub_nrm = normals[used].astype(np.float32)
            sub_uv = uvs[used].astype(np.float32)
            sub_j = joints_arr[used]
            sub_w = weights_arr[used]

            pos_acc = gb.add_accessor(sub_pos, 5126, "VEC3", target=34962, with_minmax=True)
            nrm_acc = gb.add_accessor(sub_nrm, 5126, "VEC3", target=34962)
            uv_acc = gb.add_accessor(sub_uv, 5126, "VEC2", target=34962)
            j_acc = gb.add_accessor(sub_j, 5123, "VEC4", target=34962)
            w_acc = gb.add_accessor(sub_w, 5126, "VEC4", target=34962)
            idx_acc = gb.add_accessor(remapped, 5125, "SCALAR", target=34963)

            prim: dict[str, Any] = {
                "attributes": {
                    "POSITION": pos_acc,
                    "NORMAL": nrm_acc,
                    "TEXCOORD_0": uv_acc,
                    "JOINTS_0": j_acc,
                    "WEIGHTS_0": w_acc,
                },
                "indices": idx_acc,
                "material": gltf_mat,
            }

            if include_blink:
                sub_blink = np.zeros_like(sub_pos)
                for local_i, global_vi in enumerate(used):
                    d = blink_deltas.get(int(global_vi))
                    if d is not None:
                        sub_blink[local_i, 0] = d[0] * SCALE
                        sub_blink[local_i, 1] = d[1] * SCALE
                        sub_blink[local_i, 2] = -d[2] * SCALE
                blink_acc = gb.add_accessor(
                    sub_blink, 5126, "VEC3", target=34962, with_minmax=True
                )
                prim["targets"] = [{"POSITION": blink_acc}]

            prims.append(prim)
        return prims

    face_prims = build_group_primitives(sorted(FACE_MATERIALS), include_blink=True)
    body_mats = [m["index"] for m in pmx["materials"] if m["index"] not in FACE_MATERIALS]
    body_prims = build_group_primitives(body_mats, include_blink=False)

    meshes = [
        {
            "name": "AshleyFace",
            "primitives": face_prims,
            "weights": [0.0],
            "extras": {"targetNames": ["blink"]},
        },
        {
            "name": "AshleyBody",
            "primitives": body_prims,
        },
    ]

    # 6. Build skin inverseBindMatrices (column-major translation(-joint_world)).
    ibms = np.zeros((len(kept_sorted), 16), dtype=np.float32)
    for j, wpos in enumerate(joint_world):
        m = np.eye(4, dtype=np.float32)
        m[0, 3] = -wpos[0]
        m[1, 3] = -wpos[1]
        m[2, 3] = -wpos[2]
        ibms[j] = m.T.reshape(16)
    ibm_acc = gb.add_accessor(ibms, 5126, "MAT4")

    # Nodes: 0..N-1 are skeleton joints, N = AshleyFace, N+1 = AshleyBody, N+2 = AshleyRoot
    nodes: list[dict[str, Any]] = []
    children_map: dict[int, list[int]] = {}
    for j, pmx_id in enumerate(kept_sorted):
        p = joint_parent[j]
        if p >= 0:
            local_t = joint_world[j] - joint_world[p]
            children_map.setdefault(p, []).append(j)
        else:
            local_t = joint_world[j]
        nodes.append(
            {
                "name": KEEP_BONES[pmx_id],
                "translation": [float(local_t[0]), float(local_t[1]), float(local_t[2])],
            }
        )
    for j, kids in children_map.items():
        nodes[j]["children"] = kids

    face_node_idx = len(nodes)
    nodes.append({"name": "AshleyFace", "mesh": 0, "skin": 0})
    body_node_idx = len(nodes)
    nodes.append({"name": "AshleyBody", "mesh": 1, "skin": 0})
    root_wrapper_idx = len(nodes)
    nodes.append(
        {
            "name": "Ashley",
            "children": [0, face_node_idx, body_node_idx],
        }
    )

    skins = [
        {
            "name": "AshleySkin",
            "inverseBindMatrices": ibm_acc,
            "skeleton": 0,
            "joints": list(range(len(kept_sorted))),
        }
    ]

    gltf: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "maasp-convert-ashley"},
        "scene": 0,
        "scenes": [{"name": "AshleyScene", "nodes": [root_wrapper_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "skins": skins,
        "materials": gb.materials,
        "textures": gb.textures,
        "images": gb.images,
        "samplers": gb.samplers,
        "accessors": gb.accessors,
        "bufferViews": gb.buffer_views,
        "buffers": [{"byteLength": len(gb.bin)}],
    }

    # Pack GLB 2.0 container
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(gb.bin) % 4 != 0:
        gb.bin.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(gb.bin)
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    with out_glb.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(gb.bin), 0x004E4942))
        f.write(gb.bin)

    face_tris = sum(pmx["materials"][m]["count"] // 3 for m in FACE_MATERIALS if m not in skip_mats)
    body_tris = sum(pmx["materials"][m]["count"] // 3 for m in body_mats if m not in skip_mats)
    print(
        f"[glb] wrote {out_glb} ({out_glb.stat().st_size / (1024 * 1024):.2f} MB) | "
        f"joints={len(kept_sorted)} | face_tris={face_tris} body_tris={body_tris} | "
        f"materials={len(gb.materials)} textures={len(gb.textures)}"
    )


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("Usage: convert-ashley.py <ashley_dir> <out_raw_glb>")
    build_glb(Path(sys.argv[1]), Path(sys.argv[2]))


if __name__ == "__main__":
    main()
