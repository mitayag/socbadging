#!/usr/bin/env python3
"""Draw numbered callouts on selected screenshots."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT_PATH = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
MAROON = (122, 20, 40)
GOLD = (201, 162, 39)

# (label, x, y, width, height) in normalized image coordinates.
ANNOTATIONS = {
    "ADM-13-create-faculty.png": [
        ("Institutional identity", 0.205, 0.475, 0.750, 0.055),
        ("Employee ID and department", 0.205, 0.565, 0.750, 0.055),
        ("Title", 0.205, 0.665, 0.750, 0.055),
        ("Delegated access", 0.205, 0.790, 0.750, 0.150),
    ],
    "ADM-15-create-staff.png": [
        ("Staff identity", 0.205, 0.375, 0.750, 0.060),
        ("Email and designation", 0.205, 0.475, 0.750, 0.060),
        ("Department", 0.205, 0.565, 0.365, 0.055),
        ("Assigned custom roles", 0.205, 0.670, 0.750, 0.205),
    ],
    "ADM-33-faculty-support.png": [
        ("Scoped search and filters", 0.195, 0.305, 0.790, 0.060),
        ("Account status", 0.725, 0.390, 0.090, 0.050),
        ("Support actions", 0.840, 0.390, 0.120, 0.050),
        ("Scope note", 0.195, 0.550, 0.790, 0.060),
    ],
    "ADM-32-badge-definition.png": [
        ("Usage and status", 0.200, 0.310, 0.760, 0.180),
        ("Archive or create a new version", 0.200, 0.490, 0.760, 0.160),
        ("Assign to a class section", 0.200, 0.660, 0.760, 0.150),
        ("Version history", 0.200, 0.810, 0.760, 0.075),
    ],
    "ADM-28-badge-issuance-monitoring.png": [
        ("Coverage metrics", 0.195, 0.345, 0.780, 0.190),
        ("Scoped filters", 0.195, 0.555, 0.780, 0.075),
        ("Coverage row", 0.195, 0.755, 0.780, 0.120),
        ("Review reminders", 0.195, 0.915, 0.780, 0.050),
    ],
    "FAC-31-class-settings.png": [
        ("Standardized course mapping", 0.205, 0.225, 0.560, 0.190),
        ("Read-only class details", 0.205, 0.450, 0.560, 0.400),
        ("Return to classes", 0.205, 0.885, 0.560, 0.050),
    ],
    "STU-06-badge-detail.png": [
        ("Credential status", 0.305, 0.075, 0.105, 0.030),
        ("Criteria, skills, and alignment", 0.200, 0.180, 0.760, 0.200),
        ("Metadata and downloads", 0.200, 0.455, 0.760, 0.145),
        ("Cryptographic verification", 0.200, 0.675, 0.760, 0.075),
        ("Sharing and QR code", 0.200, 0.755, 0.760, 0.235),
    ],
    "STU-07-public-verification.png": [
        ("Current status", 0.350, 0.045, 0.130, 0.030),
        ("Recipient, criteria, and issuer", 0.130, 0.145, 0.740, 0.310),
        ("Cryptographic verification", 0.130, 0.500, 0.740, 0.060),
        ("Machine-readable downloads", 0.130, 0.595, 0.740, 0.100),
        ("Sharing and QR code", 0.130, 0.715, 0.740, 0.270),
    ],
}

def main():
    font_cache = {}
    for role in ("administrator", "faculty", "student"):
        originals = ROOT / role / "screenshots" / "original"
        annotated = ROOT / role / "screenshots" / "annotated"
        annotated.mkdir(parents=True, exist_ok=True)
        for filename, callouts in ANNOTATIONS.items():
            source = originals / filename
            if not source.exists():
                continue
            img = Image.open(source).convert("RGBA")
            overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
            draw = ImageDraw.Draw(overlay)
            w, h = img.size
            size = max(32, int(w * 0.015))
            font = font_cache.setdefault(size, ImageFont.truetype(FONT_PATH, size))
            for index, (_, nx, ny, nw, nh) in enumerate(callouts, start=1):
                x1, y1 = int(nx * w), int(ny * h)
                x2, y2 = int((nx + nw) * w), int((ny + nh) * h)
                draw.rectangle([x1, y1, x2, y2], fill=(122, 20, 40, 26), outline=MAROON, width=max(3, w // 900))
                radius = int(size * 1.0)
                cx, cy = x1 - radius - 8, y1 + radius
                cx = min(max(cx, radius + 4), w - radius - 4)
                cy = min(max(cy, radius + 4), h - radius - 4)
                draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=MAROON, outline=GOLD, width=max(3, w // 900))
                text = str(index)
                bbox = draw.textbbox((0, 0), text, font=font)
                tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
                draw.text((cx - tw / 2, cy - th / 2 - bbox[1]), text, font=font, fill=(255, 255, 255, 255))
            result = Image.alpha_composite(img, overlay).convert("RGB")
            target = annotated / filename
            result.save(target, "PNG", optimize=True)
            print(f"annotated {role}/{filename} ({len(callouts)} callouts)")

if __name__ == "__main__":
    main()
