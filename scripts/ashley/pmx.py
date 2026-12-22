"""PMX binary parser, weighted vertex-morph collector, and quaternion helpers."""

from __future__ import annotations

import math
import struct
from pathlib import Path
from typing import Any

import numpy as np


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
