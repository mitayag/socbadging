#!/usr/bin/env python3
"""Build screenshot-manifest.json from the content model and capture files."""
import hashlib
import json
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
import content  # noqa: E402
from annotate import ANNOTATIONS  # noqa: E402

NOTES = {
    "FAC-24b-credential-detail-active": "Alternate capture of the credential detail page before revocation; superseded by FAC-24-credential-detail for manual figure use.",
    "FAC-34-batch-multi-row-error": "Known-issue evidence: multi-row batch commit returned the safe unavailable error and created no credentials. Deliberately excluded from the manual body and retained for the validation report.",
}


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    figure_map = {}
    for role, manual in content.MANUALS.items():
        fig_no = 0
        figures = []
        for section in manual["sections"]:
            for block in section["blocks"]:
                if block["type"] != "figure":
                    continue
                fig_no += 1
                existing = next((f for f in figures if f["name"] == block["name"]), None)
                if existing:
                    existing["uses"].append({
                        "figure": fig_no,
                        "section": section["number"],
                        "caption": block["caption"],
                    })
                    continue
                figures.append({
                    "name": block["name"],
                    "annotated": bool(block.get("annotated")),
                    "legend": block.get("legend", []),
                    "uses": [{"figure": fig_no, "section": section["number"], "caption": block["caption"]}],
                })
        figure_map[role] = figures

    payload = {
        "package": "DOC-01 HAU SOC Badging System User Manuals",
        "application_release": content.APP_VERSION,
        "document_version": content.DOC_VERSION,
        "document_date": content.DOC_DATE,
        "issuer": content.ISSUER,
        "capture": {
            "date": content.DOC_DATE,
            "environment": "Isolated documentation deployment (Docker database badging_docs on 127.0.0.1:3307, local Next.js web, worker, signer, Mailpit)",
            "browser": "Playwright Chromium",
            "viewport": "1440x900 CSS pixels",
            "device_scale_factor": 2,
            "data": "Synthetic demonstration records only; no production records, passwords, or credentials.",
        },
        "figures": figure_map,
        "screenshots": {},
    }

    for role, manual in content.MANUALS.items():
        originals = ROOT / role / "screenshots" / "original"
        annotated = ROOT / role / "screenshots" / "annotated"
        known = {f["name"]: f for f in figure_map[role]}
        records = []
        for path in sorted(originals.glob("*.png")):
            stem = path.stem
            image = Image.open(path)
            figure = known.get(stem)
            record = {
                "id": stem,
                "role": role,
                "manual": manual["title"],
                "file": str(path.relative_to(ROOT)),
                "width": image.size[0],
                "height": image.size[1],
                "sha256": sha256(path),
                "bytes": path.stat().st_size,
                "used_in_manual": bool(figure),
                "figures": figure["uses"] if figure else [],
            }
            if not figure:
                record["status"] = "supplementary-or-known-issue"
                record["note"] = NOTES.get(stem, "Captured as supporting evidence; not referenced as a manual figure.")
            else:
                record["status"] = "used"
            annotated_path = annotated / f"{stem}.png"
            if annotated_path.exists():
                ann_image = Image.open(annotated_path)
                record["annotated_copy"] = {
                    "file": str(annotated_path.relative_to(ROOT)),
                    "width": ann_image.size[0],
                    "height": ann_image.size[1],
                    "sha256": sha256(annotated_path),
                    "bytes": annotated_path.stat().st_size,
                    "callouts": [label for label, *_ in ANNOTATIONS.get(f"{stem}.png", [])],
                }
            records.append(record)
        payload["screenshots"][role] = {
            "count": len(records),
            "used": sum(1 for r in records if r["used_in_manual"]),
            "annotated": sum(1 for r in records if "annotated_copy" in r),
            "items": records,
        }

    out = ROOT / "screenshot-manifest.json"
    out.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {out}")
    for role, data in payload["screenshots"].items():
        print(f"{role}: {data['count']} originals, {data['used']} used, {data['annotated']} annotated")


if __name__ == "__main__":
    main()
