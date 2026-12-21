#!/usr/bin/env python3
"""Subset Alibaba PuHuiTi 3 Regular (400) & Medium (500) to the exact site glyphs.

Usage:
    uv run --with fonttools,brotli python scripts/subset-fonts.py <ripple_fonts_dir>
"""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools import subset


def collect_text(repo_root: Path) -> str:
    sources = [
        repo_root / "src" / "i18n.ts",
        repo_root / "src" / "App.tsx",
        repo_root / "index.html",
    ]
    chars: set[int] = set()
    # Printable ASCII
    chars.update(range(0x0020, 0x007F))
    # Common dashes, quotes, ellipsis, middle dot, arrows, math
    chars.update(range(0x2010, 0x2028))
    chars.update([0x00B7, 0x00D7, 0x2190, 0x2192, 0x2197, 0x2014, 0x2013, 0x2026])
    # CJK punctuation and fullwidth forms
    chars.update(range(0x3000, 0x3040))
    chars.update(range(0xFF00, 0xFFF0))
    for path in sources:
        if path.exists():
            for ch in path.read_text(encoding="utf-8"):
                code = ord(ch)
                if code >= 0x20:
                    chars.add(code)
    return "".join(chr(c) for c in sorted(chars))


def subset_one(src: Path, dst: Path, text: str) -> None:
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.desubroutinize = False
    opts.layout_features = ["kern", "liga", "ccmp", "locl"]
    font = subset.load_font(str(src), opts)
    subsetter = subset.Subsetter(options=opts)
    subsetter.populate(text=text)
    subsetter.subset(font)
    dst.parent.mkdir(parents=True, exist_ok=True)
    subset.save_font(font, str(dst), opts)
    print(f"[font] {dst.name}: {dst.stat().st_size / 1024:.1f} KB (from {src.name})")


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: subset-fonts.py <alibaba_puhuiti_dir>")
    src_dir = Path(sys.argv[1])
    repo_root = Path(__file__).resolve().parent.parent
    text = collect_text(repo_root)
    print(f"[font] collected {len(text)} unique codepoints")

    candidates = [
        ("55-Regular", "puhuiti-3-400.woff2"),
        ("65-Medium", "puhuiti-3-500.woff2"),
    ]
    for stem_part, out_name in candidates:
        matches = sorted(src_dir.glob(f"*{stem_part}*"))
        if not matches:
            raise FileNotFoundError(f"No font matching *{stem_part}* in {src_dir}")
        subset_one(matches[0], repo_root / "public" / "fonts" / out_name, text)


if __name__ == "__main__":
    main()
