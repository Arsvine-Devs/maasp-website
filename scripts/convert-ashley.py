#!/usr/bin/env python3
"""Convert ashley.pmx + UE5 PBR maps + optional Pixiv idle_loop.vrma into web-ready glTF (.glb).

Usage:
    uv run --with pillow,numpy python scripts/convert-ashley.py <ashley_dir> <out_raw_glb> [idle_vrma]
"""

from __future__ import annotations

import argparse
import io
import json
import math
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCALE = 0.08  # MMD ~8cm/unit -> glTF meters (~1.78m height)

# Keep clean humanoid skeleton + fingers + dynamic hair/ahoge/bow/ribbon spring bones.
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
    # Dynamic hair bangs
    1260: "spring_hair_bang_c",
    1272: "spring_hair_bang_r1",
    1273: "spring_hair_bang_l1",
    1279: "spring_hair_bang_r2",
    # Dynamic ahoge / crown tufts
    1262: "spring_hair_top_1",
    1275: "spring_hair_top_2",
    # Dynamic side locks
    1249: "spring_hair_side_r1",
    1253: "spring_hair_side_r2",
    1261: "spring_hair_side_l1",
    1274: "spring_hair_side_l2",
    1282: "spring_hair_side_l3",
    1283: "spring_hair_side_l4",
    1285: "spring_hair_side_r3",
    1286: "spring_hair_side_r4",
    # Long back/twin waves (2-segment chains)
    1247: "spring_hair_back_1",
    1248: "spring_hair_back_2",
    1327: "spring_hair_twin_l1",
    1329: "spring_hair_twin_l2",
    1328: "spring_hair_twin_r1",
    1330: "spring_hair_twin_r2",
    # Chest bow & hanging ribbons (2-segment chains)
    244: "spring_bow_l1",
    246: "spring_bow_l2",
    245: "spring_bow_r1",
    247: "spring_bow_r2",
    256: "spring_ribbon_l1",
    258: "spring_ribbon_l2",
    257: "spring_ribbon_r1",
    259: "spring_ribbon_r2",
}

VRMA_TO_JOINT: dict[str, str] = {
    "hips": "hips",
    "spine": "spine",
    "chest": "spine1",
    "upperChest": "chest",
    "neck": "neck",
    "head": "head",
    "leftShoulder": "leftShoulder",
    "leftUpperArm": "leftUpperArm",
    "leftLowerArm": "leftLowerArm",
    "leftHand": "leftHand",
    "rightShoulder": "rightShoulder",
    "rightUpperArm": "rightUpperArm",
    "rightLowerArm": "rightLowerArm",
    "rightHand": "rightHand",
    "leftUpperLeg": "leftThigh",
    "leftLowerLeg": "leftKnee",
    "leftFoot": "leftAnkle",
    "rightUpperLeg": "rightThigh",
    "rightLowerLeg": "rightKnee",
    "rightFoot": "rightAnkle",
}

SKIP_MATERIALS = {25, 26, 27, 30, 31, 32, 33, 34}
FACE_MATERIALS = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 35}

KEEP_BONES_EMBER: dict[int, str] = {
    0: "root",
    3: "hips",
    10: "lowerBody",
    11: "spine",
    12: "spine1",
    13: "chest",
    35: "neck",
    36: "head",
    38: "leftEye",
    46: "rightEye",
    57: "leftShoulder",
    59: "leftUpperArm",
    64: "leftLowerArm",
    69: "leftHand",
    92: "rightShoulder",
    94: "rightUpperArm",
    99: "rightLowerArm",
    104: "rightHand",
    127: "leftThigh",
    128: "leftKnee",
    129: "leftAnkle",
    132: "rightThigh",
    133: "rightKnee",
    134: "rightAnkle",
    # Left fingers
    71: "leftThumb0",
    72: "leftThumb1",
    73: "leftThumb2",
    74: "leftIndex1",
    75: "leftIndex2",
    76: "leftIndex3",
    77: "leftMiddle1",
    78: "leftMiddle2",
    79: "leftMiddle3",
    80: "leftRing1",
    81: "leftRing2",
    82: "leftRing3",
    83: "leftPinky1",
    84: "leftPinky2",
    85: "leftPinky3",
    # Right fingers
    106: "rightThumb0",
    107: "rightThumb1",
    108: "rightThumb2",
    109: "rightIndex1",
    110: "rightIndex2",
    111: "rightIndex3",
    112: "rightMiddle1",
    113: "rightMiddle2",
    114: "rightMiddle3",
    115: "rightRing1",
    116: "rightRing2",
    117: "rightRing3",
    118: "rightPinky1",
    119: "rightPinky2",
    120: "rightPinky3",
    # Earrings & hair spring bones (under head 36)
    162: "spring_earring_l1",
    163: "spring_earring_l2",
    164: "spring_earring_r1",
    165: "spring_earring_r2",
    272: "spring_hair_bang_c1",
    273: "spring_hair_bang_c2",
    321: "spring_hair_bang_l1",
    322: "spring_hair_bang_l2",
    329: "spring_hair_bang_l3",
    330: "spring_hair_bang_l4",
    342: "spring_hair_bang_r1",
    355: "spring_hair_bang_c3",
    333: "spring_hair_top_1",
    334: "spring_hair_top_2",
    275: "spring_hair_back_1",
    276: "spring_hair_back_2",
    277: "spring_hair_back_3",
    281: "spring_hair_side_l1",
    282: "spring_hair_side_l2",
    331: "spring_hair_side_l3",
    332: "spring_hair_side_l4",
    265: "spring_hair_side_l5",
    266: "spring_hair_side_l6",
    263: "spring_hair_side_r1",
    264: "spring_hair_side_r2",
    257: "spring_hair_side_r3",
    258: "spring_hair_side_r4",
    268: "spring_hair_side_r5",
    269: "spring_hair_side_r6",
}

SKIP_MATERIALS_EMBER = {
    11, 12, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 36
}
# M0 (body skin) has zero facial morph hits; keep it on AshleyBody to avoid morph bloat.
FACE_MATERIALS_EMBER = {1, 2, 3, 4, 5, 32, 33, 34, 35, 37}

BAKE_MORPHS_EMBER: dict[int, float] = {
    53: 0.16,
    54: 0.16,
    20: 0.18,
    21: 0.18,
    93: 0.14,
}
BLINK_MORPHS_EMBER: dict[int, float] = {32: 1.0, 33: 1.0}
SMILE_MORPHS_EMBER: dict[int, float] = {93: 0.85, 94: 0.85, 44: 0.40, 45: 0.40}
FIERCE_MORPHS_EMBER: dict[int, float] = {
    17: 0.75,  # Brow_Rage_L (16.7mm)
    18: 0.75,  # Brow_Rage_R (16.7mm)
    53: 0.75,  # Eye_Angry01_L
    54: 0.75,  # Eye_Angry01_R
    75: 0.72,  # Mouth_Twisted02 (8.8mm fierce sneer)
    65: 0.38,  # Mouth_A (10.0mm slightly parted)
    104: 0.45, # 瞳小 (tightened fierce slit pupil)
}
SMIRK_MORPHS_EMBER: dict[int, float] = {
    20: 0.55,  # Brow_Angry_L
    21: 0.55,  # Brow_Angry_R
    41: 0.50,  # Eye_Sweat01_L (cool half-lidded)
    42: 0.50,  # Eye_Sweat01_R
    75: 0.48,  # Mouth_Twisted02
    93: 0.85,  # Mouth_Smily01_L
}

# Light pleasant neutral expression base; stronger warm smile lives in morph target "smile".
BAKE_MORPHS: dict[int, float] = {
    74: 0.15,  # Mouth_Smily01_L
    75: 0.15,  # Mouth_Smily01_R
    1: 0.12,   # Brow_Relax_L
    2: 0.12,   # Brow_Relax_R
}
BLINK_MORPHS: dict[int, float] = {31: 1.0, 32: 1.0}
SMILE_MORPHS: dict[int, float] = {74: 1.0, 75: 1.0, 46: 0.25, 47: 0.25}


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


def quat_from_z(angle: float) -> np.ndarray:
    half = angle * 0.5
    return np.array([0.0, 0.0, math.sin(half), math.cos(half)], dtype=np.float64)


def quat_conj(q: np.ndarray) -> np.ndarray:
    return np.array([-q[0], -q[1], -q[2], q[3]], dtype=np.float64)


def quat_mul(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array(
        [
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz,
        ],
        dtype=np.float64,
    )


def quat_norm(q: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(q))
    if n < 1e-10:
        return np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
    return q / n


def parse_pmx(path: Path) -> dict[str, Any]:
    data = path.read_bytes()
    off = 0
    if data[0:4] != b"PMX ":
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
        off += 4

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
        off += 16 + 12 + 4 + 12
        flags = data[off]
        off += 1 + 16 + 4
        t_idx, off = read_idx(data, off, t_sz)
        _, off = read_idx(data, off, t_sz)
        off += 1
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
        off += 4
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


def collect_weighted_morph(
    vertex_morphs: dict[int, tuple[str, list[tuple[int, tuple[float, float, float]]]]],
    weights: dict[int, float],
) -> dict[int, np.ndarray]:
    out: dict[int, np.ndarray] = {}
    for morph_id, w in weights.items():
        entry = vertex_morphs.get(morph_id)
        if not entry:
            continue
        for vi, (dx, dy, dz) in entry[1]:
            acc = out.get(vi)
            if acc is None:
                out[vi] = np.array([dx * w, dy * w, dz * w], dtype=np.float32)
            else:
                acc[0] += dx * w
                acc[1] += dy * w
                acc[2] += dz * w
    return out


def encode_png(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def load_resized_rgba(path: Path, max_size: int, keep_alpha: bool) -> bytes:
    im = Image.open(path).convert("RGBA" if keep_alpha else "RGB")
    if max(im.size) > max_size:
        im = im.resize((max_size, max_size), Image.Resampling.LANCZOS)
    return encode_png(im)


def load_emissive_premul(path: Path, max_size: int) -> bytes:
    im = Image.open(path).convert("RGBA")
    if max(im.size) > max_size:
        im = im.resize((max_size, max_size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    rgb = np.clip(arr[:, :, :3] * alpha, 0.0, 255.0).astype(np.uint8)
    return encode_png(Image.fromarray(rgb, mode="RGB"))


def load_flame_rgba(path: Path, max_size: int) -> bytes:
    im = Image.open(path).convert("RGBA")
    if max(im.size) > max_size:
        im = im.resize((max_size, max_size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.uint8).copy()
    arr[arr[:, :, 3] < 6, :3] = 0
    return encode_png(Image.fromarray(arr, mode="RGBA"))


def load_dx_normal_to_gl(path: Path, size: int) -> bytes:
    im = Image.open(path).convert("RGB")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.uint8).copy()
    arr[:, :, 1] = 255 - arr[:, :, 1]
    return encode_png(Image.fromarray(arr, mode="RGB"))


def load_mra_to_orm(path: Path, size: int) -> bytes:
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
                "magFilter": 9729,
                "minFilter": 9987,
                "wrapS": 10497,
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
    mats = pmx["materials"]
    indices = pmx["indices"]
    positions = pmx["positions"]
    if len(mats) <= 29:
        return True
    m29 = mats[29]
    verts29 = np.unique(indices[m29["start"] : m29["start"] + m29["count"]])
    ref_list = [indices[mats[mi]["start"] : mats[mi]["start"] + mats[mi]["count"]] for mi in range(14, 22)]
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


def retarget_vrma_animation(
    gb: GlbBuilder,
    vrma_path: Path,
    bones: list[dict[str, Any]],
    joint_name_to_node: dict[str, int],
    joint_local_t: dict[str, np.ndarray],
    left_upper_arm_idx: int = 29,
    left_lower_arm_idx: int = 34,
) -> dict[str, Any]:
    raw = vrma_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    blob = raw[20 + jlen + 8 :]

    def read_acc(idx: int) -> np.ndarray:
        acc = g["accessors"][idx]
        bv = g["bufferViews"][acc["bufferView"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        cnt = acc["count"]
        comps = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
        arr = np.frombuffer(blob, dtype=np.float32, count=cnt * comps, offset=off).copy()
        return arr.reshape((cnt, comps)) if comps > 1 else arr

    # Compute exact A-pose rest angle from Ashley's leftUpperArm -> leftLowerArm in glTF space.
    p_sh = bones[left_upper_arm_idx]["pos"]
    p_el = bones[left_lower_arm_idx]["pos"]
    dx = (p_el[0] - p_sh[0]) * SCALE
    dy = (p_el[1] - p_sh[1]) * SCALE
    alpha = math.atan2(dy, dx)
    print(f"[vrma] measured Ashley left arm A-pose angle alpha={math.degrees(alpha):.2f} deg")

    c_left = quat_from_z(alpha)
    c_right = quat_from_z(-alpha)
    c_id = np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)

    def bind_offset(vrma_bone: str) -> np.ndarray:
        if vrma_bone in ("leftUpperArm", "leftLowerArm", "leftHand"):
            return c_left
        if vrma_bone in ("rightUpperArm", "rightLowerArm", "rightHand"):
            return c_right
        return c_id

    parent_vrma: dict[str, str] = {
        "leftUpperArm": "leftShoulder",
        "leftLowerArm": "leftUpperArm",
        "leftHand": "leftLowerArm",
        "rightUpperArm": "rightShoulder",
        "rightLowerArm": "rightUpperArm",
        "rightHand": "rightLowerArm",
    }

    hb = g["extensions"]["VRMC_vrm_animation"]["humanoid"]["humanBones"]
    node_to_hb = {v["node"]: k for k, v in hb.items()}
    anim = g["animations"][0]

    samplers_out: list[dict[str, Any]] = []
    channels_out: list[dict[str, Any]] = []
    time_acc_cache: dict[int, int] = {}

    for ch in anim["channels"]:
        target = ch["target"]
        vrma_name = node_to_hb.get(target["node"])
        if not vrma_name or vrma_name not in VRMA_TO_JOINT:
            continue
        joint_name = VRMA_TO_JOINT[vrma_name]
        node_idx = joint_name_to_node.get(joint_name)
        if node_idx is None:
            continue

        src_sampler = anim["samplers"][ch["sampler"]]
        in_idx = src_sampler["input"]
        if in_idx not in time_acc_cache:
            times = read_acc(in_idx).astype(np.float32)
            time_acc_cache[in_idx] = gb.add_accessor(times, 5126, "SCALAR", with_minmax=True)
        out_time_acc = time_acc_cache[in_idx]

        path_kind = target["path"]
        vals = read_acc(src_sampler["output"]).astype(np.float64)

        if path_kind == "rotation":
            c_b = bind_offset(vrma_name)
            c_p = bind_offset(parent_vrma.get(vrma_name, ""))
            c_b_conj = quat_conj(c_b)
            out_q = np.zeros_like(vals, dtype=np.float32)
            for k in range(vals.shape[0]):
                q_re = quat_norm(quat_mul(quat_mul(c_p, vals[k]), c_b_conj))
                out_q[k] = q_re.astype(np.float32)
            out_acc = gb.add_accessor(out_q, 5126, "VEC4")
        elif path_kind == "translation" and vrma_name == "hips":
            # Keep hips grounded with subtle natural sway (±1.5cm) relative to frame 0.
            delta = (vals - vals[0]) * 0.01
            rest_t = joint_local_t[joint_name]
            out_t = (rest_t[None, :] + delta).astype(np.float32)
            out_acc = gb.add_accessor(out_t, 5126, "VEC3")
        else:
            continue

        s_idx = len(samplers_out)
        samplers_out.append(
            {
                "input": out_time_acc,
                "output": out_acc,
                "interpolation": src_sampler.get("interpolation", "LINEAR"),
            }
        )
        channels_out.append(
            {
                "sampler": s_idx,
                "target": {"node": node_idx, "path": path_kind},
            }
        )

    print(f"[vrma] embedded IdleLoop with {len(channels_out)} channels")
    return {
        "name": "IdleLoop",
        "samplers": samplers_out,
        "channels": channels_out,
    }


def build_glb(ashley_dir: Path, out_glb: Path, vrma_path: Path | None) -> None:
    pmx = parse_pmx(ashley_dir / "ashley.pmx")
    skip_mats = set(SKIP_MATERIALS)
    if should_skip_coat_buttons(pmx):
        skip_mats.add(29)

    positions = pmx["positions"].copy()
    normals = pmx["normals"].copy()
    uvs = pmx["uvs"].copy()
    indices = pmx["indices"]
    bones = pmx["bones"]

    for morph_id, weight in BAKE_MORPHS.items():
        entry = pmx["vertex_morphs"].get(morph_id)
        if not entry:
            continue
        for vi, (dx, dy, dz) in entry[1]:
            positions[vi, 0] += dx * weight
            positions[vi, 1] += dy * weight
            positions[vi, 2] += dz * weight

    blink_deltas = collect_weighted_morph(pmx["vertex_morphs"], BLINK_MORPHS)
    smile_deltas = collect_weighted_morph(pmx["vertex_morphs"], SMILE_MORPHS)

    positions[:, 2] *= -1.0
    positions *= SCALE
    normals[:, 2] *= -1.0
    n_len = np.linalg.norm(normals, axis=1, keepdims=True)
    n_len[n_len < 1e-8] = 1.0
    normals /= n_len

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
    bone_remap = [
        pmx_to_joint[bi] if bi in pmx_to_joint else pmx_to_joint[nearest_kept_ancestor(bi)]
        for bi in range(len(bones))
    ]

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

    gb = GlbBuilder()
    tex_dir = ashley_dir / "tex"
    extra_dir = ashley_dir / "其他"

    t_face = gb.add_texture_png(load_resized_rgba(tex_dir / "颜.png", 1024, False), "face_base")
    t_skin = gb.add_texture_png(load_resized_rgba(tex_dir / "体.png", 512, False), "skin_base")
    t_iris = gb.add_texture_png(load_resized_rgba(tex_dir / "目.png", 1024, True), "iris_base")
    t_eyeshadow = gb.add_texture_png(load_resized_rgba(tex_dir / "目影.png", 256, True), "eyeshadow_base")
    t_eyelight = gb.add_texture_png(load_resized_rgba(tex_dir / "目光.png", 512, True), "eyelight_base")
    t_hair = gb.add_texture_png(load_resized_rgba(tex_dir / "发.png", 1024, False), "hair_base")
    t_hair_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Hair01_A_N.png", 512), "hair_normal")
    t_hat = gb.add_texture_png(load_resized_rgba(tex_dir / "帽.png", 1024, False), "hat_base")
    t_hat_orm = gb.add_texture_png(load_mra_to_orm(extra_dir / "T_AshleyWorld_Hat01_A_MRA.png", 512), "hat_orm")
    t_hat_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Hat01_A_N.png", 512), "hat_normal")
    t_coat_a = gb.add_texture_png(load_resized_rgba(tex_dir / "衣.png", 1024, False), "coat_a_base")
    t_coat_a_orm = gb.add_texture_png(load_mra_to_orm(extra_dir / "T_AshleyWorld_Body01_A_MRA.png", 512), "coat_a_orm")
    t_coat_a_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Body01_A_N.png", 512), "coat_a_normal")
    t_coat_b = gb.add_texture_png(load_resized_rgba(tex_dir / "衣2.png", 1024, True), "coat_b_base")
    t_coat_b_orm = gb.add_texture_png(load_mra_to_orm(extra_dir / "T_AshleyWorld_Body01_B_MRA.png", 512), "coat_b_orm")
    t_coat_b_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Body01_B_N.png", 512), "coat_b_normal")

    m_face = gb.add_material({"name": "mat_face", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.88}})
    m_skin = gb.add_material({"name": "mat_skin", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_skin}, "metallicFactor": 0.0, "roughnessFactor": 0.88}})
    m_brows = gb.add_material({"name": "mat_brows", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.85}})
    m_sclera = gb.add_material({"name": "mat_sclera", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_iris = gb.add_material({"name": "mat_iris", "alphaMode": "MASK", "alphaCutoff": 0.5, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_iris}, "metallicFactor": 0.0, "roughnessFactor": 0.25}})
    m_eyeshadow = gb.add_material({"name": "mat_eyeshadow", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyeshadow}, "baseColorFactor": [1.0, 1.0, 1.0, 0.55], "metallicFactor": 0.0, "roughnessFactor": 0.65}})
    m_eyelight = gb.add_material({"name": "mat_eyelight", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyelight}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})
    m_mouth = gb.add_material({"name": "mat_mouth", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_hair = gb.add_material({"name": "mat_hair", "doubleSided": True, "normalTexture": {"index": t_hair_n, "scale": 0.5}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_hair}, "metallicFactor": 0.05, "roughnessFactor": 0.48}})
    m_hat = gb.add_material({"name": "mat_hat", "doubleSided": True, "normalTexture": {"index": t_hat_n, "scale": 0.7}, "occlusionTexture": {"index": t_hat_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_hat}, "metallicRoughnessTexture": {"index": t_hat_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})
    m_coat_a = gb.add_material({"name": "mat_coat_a", "doubleSided": True, "normalTexture": {"index": t_coat_a_n, "scale": 0.75}, "occlusionTexture": {"index": t_coat_a_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_coat_a}, "metallicRoughnessTexture": {"index": t_coat_a_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})
    m_coat_b = gb.add_material({"name": "mat_coat_b", "doubleSided": True, "normalTexture": {"index": t_coat_b_n, "scale": 0.75}, "occlusionTexture": {"index": t_coat_b_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_coat_b}, "metallicRoughnessTexture": {"index": t_coat_b_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})
    m_coat_b_alpha = gb.add_material({"name": "mat_coat_b_alpha", "alphaMode": "MASK", "alphaCutoff": 0.45, "doubleSided": True, "normalTexture": {"index": t_coat_b_n, "scale": 0.75}, "occlusionTexture": {"index": t_coat_b_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_coat_b}, "metallicRoughnessTexture": {"index": t_coat_b_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})

    pmx_mat_map: dict[int, int] = {
        0: m_face, 1: m_skin, 2: m_skin, 3: m_brows, 4: m_sclera, 5: m_iris,
        6: m_eyeshadow, 7: m_eyelight, 8: m_mouth, 9: m_mouth, 10: m_mouth,
        11: m_hair, 12: m_hair, 13: m_hat, 14: m_coat_a, 15: m_coat_b,
        16: m_coat_b, 17: m_coat_b, 18: m_coat_b, 19: m_coat_b, 20: m_coat_b,
        21: m_coat_b, 22: m_coat_b_alpha, 23: m_coat_b_alpha, 24: m_coat_b,
        26: m_coat_b, 27: m_coat_b, 28: m_coat_b, 29: m_coat_b, 35: m_eyeshadow,
    }

    def build_morph_accessor(used: np.ndarray, deltas: dict[int, np.ndarray]) -> int:
        sub = np.zeros((used.shape[0], 3), dtype=np.float32)
        for local_i, global_vi in enumerate(used):
            d = deltas.get(int(global_vi))
            if d is not None:
                sub[local_i, 0] = d[0] * SCALE
                sub[local_i, 1] = d[1] * SCALE
                sub[local_i, 2] = -d[2] * SCALE
        return gb.add_accessor(sub, 5126, "VEC3", target=34962, with_minmax=True)

    def build_group_primitives(mat_indices: list[int], with_morphs: bool) -> list[dict[str, Any]]:
        buckets: dict[int, list[np.ndarray]] = {}
        for mi in mat_indices:
            if mi in skip_mats or mi not in pmx_mat_map:
                continue
            mat_info = pmx["materials"][mi]
            if mat_info["count"] <= 0:
                continue
            raw_idx = indices[mat_info["start"] : mat_info["start"] + mat_info["count"]]
            tri = raw_idx.reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
            buckets.setdefault(pmx_mat_map[mi], []).append(tri)

        prims: list[dict[str, Any]] = []
        for gltf_mat, chunks in buckets.items():
            full_idx = np.concatenate(chunks)
            used, remapped = np.unique(full_idx, return_inverse=True)
            remapped = remapped.astype(np.uint32)

            prim: dict[str, Any] = {
                "attributes": {
                    "POSITION": gb.add_accessor(positions[used].astype(np.float32), 5126, "VEC3", target=34962, with_minmax=True),
                    "NORMAL": gb.add_accessor(normals[used].astype(np.float32), 5126, "VEC3", target=34962),
                    "TEXCOORD_0": gb.add_accessor(uvs[used].astype(np.float32), 5126, "VEC2", target=34962),
                    "JOINTS_0": gb.add_accessor(joints_arr[used], 5123, "VEC4", target=34962),
                    "WEIGHTS_0": gb.add_accessor(weights_arr[used], 5126, "VEC4", target=34962),
                },
                "indices": gb.add_accessor(remapped, 5125, "SCALAR", target=34963),
                "material": gltf_mat,
            }
            if with_morphs:
                prim["targets"] = [
                    {"POSITION": build_morph_accessor(used, blink_deltas)},
                    {"POSITION": build_morph_accessor(used, smile_deltas)},
                ]
            prims.append(prim)
        return prims

    face_prims = build_group_primitives(sorted(FACE_MATERIALS), with_morphs=True)
    body_mats = [m["index"] for m in pmx["materials"] if m["index"] not in FACE_MATERIALS]
    body_prims = build_group_primitives(body_mats, with_morphs=False)

    meshes = [
        {
            "name": "AshleyFace",
            "primitives": face_prims,
            "weights": [0.0, 0.0],
            "extras": {"targetNames": ["blink", "smile"]},
        },
        {
            "name": "AshleyBody",
            "primitives": body_prims,
        },
    ]

    ibms = np.zeros((len(kept_sorted), 16), dtype=np.float32)
    for j, wpos in enumerate(joint_world):
        m = np.eye(4, dtype=np.float32)
        m[0, 3] = -wpos[0]
        m[1, 3] = -wpos[1]
        m[2, 3] = -wpos[2]
        ibms[j] = m.T.reshape(16)
    ibm_acc = gb.add_accessor(ibms, 5126, "MAT4")

    nodes: list[dict[str, Any]] = []
    children_map: dict[int, list[int]] = {}
    joint_name_to_node: dict[str, int] = {}
    joint_local_t: dict[str, np.ndarray] = {}

    for j, pmx_id in enumerate(kept_sorted):
        p = joint_parent[j]
        if p >= 0:
            local_t = joint_world[j] - joint_world[p]
            children_map.setdefault(p, []).append(j)
        else:
            local_t = joint_world[j]
        name = KEEP_BONES[pmx_id]
        joint_name_to_node[name] = j
        joint_local_t[name] = local_t.copy()
        nodes.append(
            {
                "name": name,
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
    nodes.append({"name": "Ashley", "children": [0, face_node_idx, body_node_idx]})

    skins = [
        {
            "name": "AshleySkin",
            "inverseBindMatrices": ibm_acc,
            "skeleton": 0,
            "joints": list(range(len(kept_sorted))),
        }
    ]

    animations: list[dict[str, Any]] = []
    if vrma_path and vrma_path.exists():
        animations.append(retarget_vrma_animation(gb, vrma_path, bones, joint_name_to_node, joint_local_t))

    write_glb(
        out_glb,
        gb,
        nodes,
        meshes,
        skins,
        root_wrapper_idx,
        animations,
        scene_name="AshleyScene",
        meta_label=f"joints={len(kept_sorted)} | morphs=2 (blink,smile)",
    )


def write_glb(
    out_glb: Path,
    gb: GlbBuilder,
    nodes: list[dict[str, Any]],
    meshes: list[dict[str, Any]],
    skins: list[dict[str, Any]],
    root_wrapper_idx: int,
    animations: list[dict[str, Any]],
    scene_name: str,
    meta_label: str,
) -> None:
    gltf: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "maasp-convert-ashley"},
        "scene": 0,
        "scenes": [{"name": scene_name, "nodes": [root_wrapper_idx]}],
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
    if animations:
        gltf["animations"] = animations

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

    print(
        f"[glb] wrote {out_glb} ({out_glb.stat().st_size / (1024 * 1024):.2f} MB) | "
        f"{meta_label} | animations={len(animations)}"
    )


def build_glb_ember(ashley_dir: Path, out_glb: Path, vrma_path: Path | None) -> None:
    pmx = parse_pmx(ashley_dir / "厄什莉.pmx")
    positions = pmx["positions"].copy()
    normals = pmx["normals"].copy()
    uvs = pmx["uvs"].copy()
    indices = pmx["indices"]
    bones = pmx["bones"]

    for morph_id, weight in BAKE_MORPHS_EMBER.items():
        entry = pmx["vertex_morphs"].get(morph_id)
        if not entry:
            continue
        for vi, (dx, dy, dz) in entry[1]:
            positions[vi, 0] += dx * weight
            positions[vi, 1] += dy * weight
            positions[vi, 2] += dz * weight

    morph_specs = [
        ("blink", collect_weighted_morph(pmx["vertex_morphs"], BLINK_MORPHS_EMBER)),
        ("smile", collect_weighted_morph(pmx["vertex_morphs"], SMILE_MORPHS_EMBER)),
        ("fierce", collect_weighted_morph(pmx["vertex_morphs"], FIERCE_MORPHS_EMBER)),
        ("smirk", collect_weighted_morph(pmx["vertex_morphs"], SMIRK_MORPHS_EMBER)),
    ]

    positions[:, 2] *= -1.0
    positions *= SCALE
    normals[:, 2] *= -1.0
    n_len = np.linalg.norm(normals, axis=1, keepdims=True)
    n_len[n_len < 1e-8] = 1.0
    normals /= n_len

    kept_set = set(KEEP_BONES_EMBER.keys())

    def nearest_kept_ancestor(bi: int) -> int:
        cur = bones[bi]["parent"]
        seen: set[int] = set()
        while cur >= 0 and cur not in seen:
            if cur in kept_set:
                return cur
            seen.add(cur)
            cur = bones[cur]["parent"]
        return 0

    kept_sorted = sorted(KEEP_BONES_EMBER.keys())
    pmx_to_joint: dict[int, int] = {pmx_id: j for j, pmx_id in enumerate(kept_sorted)}
    bone_remap = [
        pmx_to_joint[bi] if bi in pmx_to_joint else pmx_to_joint[nearest_kept_ancestor(bi)]
        for bi in range(len(bones))
    ]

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

    gb = GlbBuilder()
    tex_dir = ashley_dir / "tex"

    t_skin = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_skin01_a.png", 1024, False), "ember_skin_base")
    t_skin_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_skin01_fire.png", 1024), "ember_skin_emis")
    t_face = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_face01_a.png", 1024, False), "ember_face_base")
    t_iris = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_pupil01.png", 512, True), "ember_iris_base")
    t_eyelight = gb.add_texture_png(load_resized_rgba(tex_dir / "ashleydefault_pupil01_a_mc.png", 512, True), "ember_eyelight")
    t_eyeshadow = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_eyetrans01_a_d.png", 256, True), "ember_eyeshadow")
    t_skirt = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_a_cbt2.png", 1024, True), "ember_skirt_base")
    t_skirt_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_body01_a_firre.png", 1024), "ember_skirt_emis")
    t_dress = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_b_d_cbt2.png", 1024, True), "ember_dress_base")
    t_dress_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_body01_b_fire.png", 1024), "ember_dress_emis")
    t_nails = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_b.png", 1024, False), "ember_nails_base")
    t_heels_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_body01_b_al.png", 1024), "ember_heels_emis")
    t_feathers = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_c_cbt2.png", 1024, True), "ember_feathers_base")
    t_crown = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_hat01_a.png", 1024, False), "ember_crown_base")
    t_crown_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_hat01_a_al.png", 1024), "ember_crown_emis")
    t_hair = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_hair01_cbt2_t.png", 1024, False), "ember_hair_base")
    t_flame = gb.add_texture_png(load_flame_rgba(tex_dir / "fireall.png", 512), "ember_hair_flame")

    m_skin = gb.add_material({"name": "mat_skin_ember", "emissiveTexture": {"index": t_skin_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_skin}, "metallicFactor": 0.0, "roughnessFactor": 0.86}})
    m_face = gb.add_material({"name": "mat_face", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.88}})
    m_mouth = gb.add_material({"name": "mat_mouth", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_brows = gb.add_material({"name": "mat_brows", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.85}})
    m_sclera = gb.add_material({"name": "mat_sclera", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_iris = gb.add_material({"name": "mat_iris_ember", "alphaMode": "MASK", "alphaCutoff": 0.5, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_iris}, "metallicFactor": 0.0, "roughnessFactor": 0.25}})
    m_eyelight = gb.add_material({"name": "mat_eyelight", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyelight}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})
    m_iris_glow = gb.add_material({"name": "mat_iris_glow", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_iris}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})
    m_eyeshadow = gb.add_material({"name": "mat_eyeshadow", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyeshadow}, "baseColorFactor": [1.0, 1.0, 1.0, 0.55], "metallicFactor": 0.0, "roughnessFactor": 0.65}})
    m_skirt = gb.add_material({"name": "mat_skirt_ember", "alphaMode": "MASK", "alphaCutoff": 0.4, "doubleSided": True, "emissiveTexture": {"index": t_skirt_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_skirt}, "metallicFactor": 0.1, "roughnessFactor": 0.68}})
    m_dress = gb.add_material({"name": "mat_dress_ember", "alphaMode": "MASK", "alphaCutoff": 0.4, "doubleSided": True, "emissiveTexture": {"index": t_dress_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_dress}, "metallicFactor": 0.15, "roughnessFactor": 0.62}})
    m_nails = gb.add_material({"name": "mat_nails", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_nails}, "metallicFactor": 0.1, "roughnessFactor": 0.5}})
    m_heels = gb.add_material({"name": "mat_heels_ember", "doubleSided": True, "emissiveTexture": {"index": t_heels_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_nails}, "metallicFactor": 0.35, "roughnessFactor": 0.42}})
    m_feathers = gb.add_material({"name": "mat_feathers_ember", "alphaMode": "MASK", "alphaCutoff": 0.35, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_feathers}, "metallicFactor": 0.35, "roughnessFactor": 0.45}})
    m_crown = gb.add_material({"name": "mat_crown_ember", "doubleSided": True, "emissiveTexture": {"index": t_crown_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_crown}, "metallicFactor": 0.45, "roughnessFactor": 0.42}})
    m_hair = gb.add_material({"name": "mat_hair_ember", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_hair}, "metallicFactor": 0.05, "roughnessFactor": 0.48}})
    m_flame = gb.add_material({"name": "mat_hair_flame", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_flame}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})

    pmx_mat_map: dict[int, int] = {
        0: m_skin,
        1: m_face,
        2: m_mouth,
        3: m_mouth,
        4: m_brows,
        5: m_sclera,
        6: m_skirt,
        7: m_skirt,
        8: m_dress,
        9: m_dress,
        10: m_nails,
        13: m_feathers,
        14: m_heels,
        15: m_crown,
        32: m_iris,
        33: m_eyelight,
        34: m_iris_glow,
        35: m_eyeshadow,
        37: m_eyeshadow,
        38: m_hair,
        39: m_hair,
        40: m_flame,
        41: m_flame,
    }

    def build_morph_accessor(used: np.ndarray, deltas: dict[int, np.ndarray]) -> int:
        sub = np.zeros((used.shape[0], 3), dtype=np.float32)
        for local_i, global_vi in enumerate(used):
            d = deltas.get(int(global_vi))
            if d is not None:
                sub[local_i, 0] = d[0] * SCALE
                sub[local_i, 1] = d[1] * SCALE
                sub[local_i, 2] = -d[2] * SCALE
        return gb.add_accessor(sub, 5126, "VEC3", target=34962, with_minmax=True)

    def build_group_primitives(mat_indices: list[int], with_morphs: bool) -> list[dict[str, Any]]:
        buckets: dict[int, list[np.ndarray]] = {}
        for mi in mat_indices:
            if mi in SKIP_MATERIALS_EMBER or mi not in pmx_mat_map:
                continue
            mat_info = pmx["materials"][mi]
            if mat_info["count"] <= 0:
                continue
            raw_idx = indices[mat_info["start"] : mat_info["start"] + mat_info["count"]]
            tri = raw_idx.reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
            buckets.setdefault(pmx_mat_map[mi], []).append(tri)

        prims: list[dict[str, Any]] = []
        for gltf_mat, chunks in buckets.items():
            full_idx = np.concatenate(chunks)
            used, remapped = np.unique(full_idx, return_inverse=True)
            remapped = remapped.astype(np.uint32)
            prim: dict[str, Any] = {
                "attributes": {
                    "POSITION": gb.add_accessor(positions[used].astype(np.float32), 5126, "VEC3", target=34962, with_minmax=True),
                    "NORMAL": gb.add_accessor(normals[used].astype(np.float32), 5126, "VEC3", target=34962),
                    "TEXCOORD_0": gb.add_accessor(uvs[used].astype(np.float32), 5126, "VEC2", target=34962),
                    "JOINTS_0": gb.add_accessor(joints_arr[used], 5123, "VEC4", target=34962),
                    "WEIGHTS_0": gb.add_accessor(weights_arr[used], 5126, "VEC4", target=34962),
                },
                "indices": gb.add_accessor(remapped, 5125, "SCALAR", target=34963),
                "material": gltf_mat,
            }
            if with_morphs:
                prim["targets"] = [
                    {"POSITION": build_morph_accessor(used, d)} for _, d in morph_specs
                ]
            prims.append(prim)
        return prims

    face_prims = build_group_primitives(sorted(FACE_MATERIALS_EMBER), with_morphs=True)
    body_mats = [m["index"] for m in pmx["materials"] if m["index"] not in FACE_MATERIALS_EMBER]
    body_prims = build_group_primitives(body_mats, with_morphs=False)

    meshes: list[dict[str, Any]] = [
        {
            "name": "AshleyFace",
            "primitives": face_prims,
            "weights": [0.0] * len(morph_specs),
            "extras": {"targetNames": [name for name, _ in morph_specs]},
        },
        {
            "name": "AshleyBody",
            "primitives": body_prims,
        },
    ]

    ibms = np.zeros((len(kept_sorted), 16), dtype=np.float32)
    for j, wpos in enumerate(joint_world):
        m = np.eye(4, dtype=np.float32)
        m[0, 3] = -wpos[0]
        m[1, 3] = -wpos[1]
        m[2, 3] = -wpos[2]
        ibms[j] = m.T.reshape(16)
    ibm_acc = gb.add_accessor(ibms, 5126, "MAT4")

    nodes: list[dict[str, Any]] = []
    children_map: dict[int, list[int]] = {}
    joint_name_to_node: dict[str, int] = {}
    joint_local_t: dict[str, np.ndarray] = {}

    for j, pmx_id in enumerate(kept_sorted):
        p = joint_parent[j]
        if p >= 0:
            local_t = joint_world[j] - joint_world[p]
            children_map.setdefault(p, []).append(j)
        else:
            local_t = joint_world[j]
        name = KEEP_BONES_EMBER[pmx_id]
        joint_name_to_node[name] = j
        joint_local_t[name] = local_t.copy()
        nodes.append(
            {
                "name": name,
                "translation": [float(local_t[0]), float(local_t[1]), float(local_t[2])],
            }
        )

    # Optional molten greatsword attached cleanly to rightHand joint.
    sword_path = ashley_dir / "熔铁大剑.pmx"
    has_sword = False
    if sword_path.exists():
        spmx = parse_pmx(sword_path)
        spos = spmx["positions"].copy()
        snorm = spmx["normals"].copy()
        suv = spmx["uvs"].copy()
        spos[:, 2] *= -1.0
        spos *= SCALE
        snorm[:, 2] *= -1.0
        sn_len = np.linalg.norm(snorm, axis=1, keepdims=True)
        sn_len[sn_len < 1e-8] = 1.0
        snorm /= sn_len

        m0 = spmx["materials"][0]
        raw_sidx = spmx["indices"][m0["start"] : m0["start"] + m0["count"]]
        stri = raw_sidx.reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
        sused, sremapped = np.unique(stri, return_inverse=True)
        sremapped = sremapped.astype(np.uint32)

        t_sword = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_sword01_a.png", 1024, False), "ember_sword_base")
        t_sword_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_sword01_a_al.png", 1024), "ember_sword_emis")
        m_sword = gb.add_material({"name": "mat_sword_ember", "doubleSided": True, "emissiveTexture": {"index": t_sword_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_sword}, "metallicFactor": 0.65, "roughnessFactor": 0.32}})

        sword_mesh_idx = len(meshes)
        meshes.append(
            {
                "name": "EmberSword",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": gb.add_accessor(spos[sused].astype(np.float32), 5126, "VEC3", target=34962, with_minmax=True),
                            "NORMAL": gb.add_accessor(snorm[sused].astype(np.float32), 5126, "VEC3", target=34962),
                            "TEXCOORD_0": gb.add_accessor(suv[sused].astype(np.float32), 5126, "VEC2", target=34962),
                        },
                        "indices": gb.add_accessor(sremapped, 5125, "SCALAR", target=34963),
                        "material": m_sword,
                    }
                ],
            }
        )
        sword_node_idx = len(nodes)
        nodes.append(
            {
                "name": "emberSword",
                "mesh": sword_mesh_idx,
                "translation": [-0.045, -0.035, 0.012],
            }
        )
        rh_idx = joint_name_to_node["rightHand"]
        children_map.setdefault(rh_idx, []).append(sword_node_idx)
        has_sword = True

    for j, kids in children_map.items():
        nodes[j]["children"] = kids

    face_node_idx = len(nodes)
    nodes.append({"name": "AshleyFace", "mesh": 0, "skin": 0})
    body_node_idx = len(nodes)
    nodes.append({"name": "AshleyBody", "mesh": 1, "skin": 0})
    root_wrapper_idx = len(nodes)
    nodes.append({"name": "AshleyEmber", "children": [0, face_node_idx, body_node_idx]})

    skins = [
        {
            "name": "AshleyEmberSkin",
            "inverseBindMatrices": ibm_acc,
            "skeleton": 0,
            "joints": list(range(len(kept_sorted))),
        }
    ]

    animations: list[dict[str, Any]] = []
    if vrma_path and vrma_path.exists():
        animations.append(
            retarget_vrma_animation(
                gb,
                vrma_path,
                bones,
                joint_name_to_node,
                joint_local_t,
                left_upper_arm_idx=59,
                left_lower_arm_idx=64,
            )
        )

    write_glb(
        out_glb,
        gb,
        nodes,
        meshes,
        skins,
        root_wrapper_idx,
        animations,
        scene_name="AshleyEmberScene",
        meta_label=f"form=ember | joints={len(kept_sorted)} | morphs=4 (blink,smile,fierce,smirk) | sword={has_sword}",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert Ashley PMX assets to glTF (.glb)")
    parser.add_argument("ashley_dir", type=Path)
    parser.add_argument("out_raw_glb", type=Path)
    parser.add_argument("idle_vrma", nargs="?", type=Path, default=None)
    parser.add_argument("--form", choices=["normal", "ember"], default="normal")
    args = parser.parse_args()
    if args.form == "ember":
        build_glb_ember(args.ashley_dir, args.out_raw_glb, args.idle_vrma)
    else:
        build_glb(args.ashley_dir, args.out_raw_glb, args.idle_vrma)


if __name__ == "__main__":
    main()
