"""GLB binary builder and image/texture conversion helpers."""

from __future__ import annotations

import io
import json
import struct
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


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
            {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}
        ]

    def _align4(self) -> None:
        rem = len(self.bin) % 4
        if rem:
            self.bin.extend(b"\x00" * (4 - rem))

    def add_bytes(self, raw: bytes, target: int | None = None) -> int:
        self._align4()
        offset = len(self.bin)
        self.bin.extend(raw)
        bv: dict[str, Any] = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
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
