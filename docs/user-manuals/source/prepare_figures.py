#!/usr/bin/env python3
"""Prepare print-ready figure variants, splitting very tall screenshots."""
import json
import math
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
import content  # noqa: E402

MAX_RATIO = 1.5
TARGET_RATIO = 1.2
MAX_PARTS = 4


def plan_parts(width, height):
    ratio = height / width
    if ratio <= MAX_RATIO:
        return [("full", 0, height)]
    count = min(MAX_PARTS, max(2, math.ceil(ratio / TARGET_RATIO)))
    overlap = int(min(height * 0.04, width * 0.10))
    part_height = math.ceil((height + overlap * (count - 1)) / count)
    plan = []
    for i in range(count):
        top = i * (part_height - overlap)
        bottom = min(height, top + part_height)
        plan.append((f"part{i + 1}", top, bottom))
        if bottom >= height:
            break
    return plan


def main():
    result = {}
    for role, manual in content.MANUALS.items():
        originals = ROOT / role / "screenshots" / "original"
        annotated = ROOT / role / "screenshots" / "annotated"
        outdir = ROOT / role / "screenshots" / "print"
        outdir.mkdir(parents=True, exist_ok=True)
        figures = {}
        seen = set()
        for section in manual["sections"]:
            for block in section["blocks"]:
                if block["type"] != "figure":
                    continue
                name = block["name"]
                if name in seen:
                    continue
                seen.add(name)
                source = originals / f"{name}.png"
                used_annotated = False
                if block.get("annotated") and (annotated / f"{name}.png").exists():
                    source = annotated / f"{name}.png"
                    used_annotated = True
                if not source.exists():
                    raise FileNotFoundError(source)
                img = Image.open(source)
                width, height = img.size
                parts = []
                for suffix, top, bottom in plan_parts(width, height):
                    if suffix == "full":
                        parts.append({"path": str(source), "width": width, "height": height})
                        continue
                    target = outdir / f"{name}__{suffix}.png"
                    img.crop((0, top, width, bottom)).save(target, "PNG", optimize=True)
                    parts.append({"path": str(target), "width": width, "height": bottom - top})
                figures[name] = {
                    "source": str(source),
                    "annotated": used_annotated,
                    "parts": parts,
                }
        result[role] = figures
        print(f"{role}: {len(figures)} figures, {sum(len(v['parts']) for v in figures.values())} printed images")
    target = ROOT / "source" / "figures.json"
    target.write_text(json.dumps(result, indent=2))
    print(f"wrote {target}")


if __name__ == "__main__":
    main()
