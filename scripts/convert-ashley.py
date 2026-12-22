#!/usr/bin/env python3
"""Convert Ashley PMX assets + optional VRMA clips into web-ready glTF (.glb).

Usage:
    uv run --with pillow,numpy python scripts/convert-ashley.py <ashley_dir> <out_raw_glb> [idle_vrma] [--clip Name=path.vrma ...] [--form normal|ember]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ashley import build_glb, build_glb_ember


def _parse_clips(specs: list[str]) -> list[tuple[str, Path]]:
    out: list[tuple[str, Path]] = []
    for raw in specs:
        if "=" not in raw:
            raise ValueError(f"Expected --clip Name=path.vrma, got: {raw}")
        name, path_str = raw.split("=", 1)
        out.append((name.strip(), Path(path_str.strip())))
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert Ashley PMX assets to glTF (.glb)")
    parser.add_argument("ashley_dir", type=Path)
    parser.add_argument("out_raw_glb", type=Path)
    parser.add_argument("idle_vrma", nargs="?", type=Path, default=None)
    parser.add_argument("--clip", action="append", default=[], help="Named clip as Name=path.vrma")
    parser.add_argument("--form", choices=["normal", "ember"], default="normal")
    args = parser.parse_args()
    clips = _parse_clips(args.clip)
    if args.idle_vrma and all(name != "IdleLoop" for name, _ in clips):
        clips.insert(0, ("IdleLoop", args.idle_vrma))
    if args.form == "ember":
        build_glb_ember(args.ashley_dir, args.out_raw_glb, args.idle_vrma, vrma_clips=clips or None)
    else:
        build_glb(args.ashley_dir, args.out_raw_glb, args.idle_vrma, vrma_clips=clips or None)


if __name__ == "__main__":
    main()
