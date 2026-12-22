#!/usr/bin/env python3
"""Convert Ashley PMX assets + optional idle_loop.vrma into web-ready glTF (.glb).

Usage:
    uv run --with pillow,numpy python scripts/convert-ashley.py <ashley_dir> <out_raw_glb> [idle_vrma] [--form normal|ember]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ashley import build_glb, build_glb_ember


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
