#!/usr/bin/env python3
"""Build the three PDF manuals from the shared content model."""
import html
import json
import re
import subprocess
import sys
from pathlib import Path

import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
import content  # noqa: E402

BUILD = Path("/tmp/manual-build")
BUILD.mkdir(parents=True, exist_ok=True)
FIGURES = json.loads((ROOT / "source" / "figures.json").read_text())
LOGO = ROOT.parents[1] / "public" / "images" / "hausoclogo.png"

MAROON = "#7A1428"
GOLD = "#C9A227"
INK = "#1F2933"
MUTED = "#52606D"

CSS = """
* { box-sizing: border-box; }
@page { size: A4; margin: 22mm 17mm 20mm 17mm; }
html, body { margin: 0; padding: 0; }
body { font-family: "Helvetica Neue", Arial, sans-serif; font-size: 9.6pt; line-height: 1.55; color: #1F2933; }
.cover { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always; }
.cover .band { position: absolute; inset: 0 0 auto 0; height: 92mm; background: #7A1428; }
.cover .band:after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 4mm; background: #C9A227; }
.cover .logo { position: absolute; top: 22mm; left: 20mm; width: 31mm; height: 31mm; border-radius: 50%; background: #fff; padding: 2mm; }
.cover .eyebrow { position: absolute; top: 29mm; left: 60mm; color: #F6E7B0; font-size: 10pt; letter-spacing: 1.8pt; text-transform: uppercase; }
.cover .school { position: absolute; top: 37mm; left: 60mm; color: #fff; font-size: 20pt; font-weight: 700; }
.cover .system { position: absolute; top: 49mm; left: 60mm; color: #F3D9DF; font-size: 11pt; letter-spacing: .4pt; }
.cover .kind { position: absolute; top: 118mm; left: 20mm; right: 20mm; color: #7A1428; font-size: 11pt; font-weight: 700; letter-spacing: 2.6pt; text-transform: uppercase; }
.cover h1 { position: absolute; top: 128mm; left: 20mm; right: 20mm; margin: 0; font-family: Georgia, serif; font-size: 38pt; line-height: 1.08; color: #1F2933; }
.cover .subtitle { position: absolute; top: 168mm; left: 20mm; right: 30mm; margin: 0; font-size: 15pt; line-height: 1.35; color: #52606D; }
.cover .rule { position: absolute; top: 188mm; left: 20mm; width: 46mm; height: 2.2mm; background: #C9A227; }
.cover .meta { position: absolute; top: 202mm; left: 20mm; right: 20mm; font-size: 9pt; color: #52606D; }
.cover .meta table { width: 100%; border-collapse: collapse; }
.cover .meta td { padding: 2.2mm 0; border-bottom: .5pt solid #E4E7EB; vertical-align: top; }
.cover .meta td:first-child { width: 38mm; color: #7A1428; font-weight: 700; text-transform: uppercase; letter-spacing: .7pt; font-size: 7.8pt; }
.cover .notice { position: absolute; left: 20mm; right: 20mm; bottom: 18mm; font-size: 7.8pt; color: #7B8794; border-top: .6pt solid #D9DEE5; padding-top: 3mm; }
.toc { break-after: page; page-break-after: always; }
.toc h2 { font-family: Georgia, serif; font-size: 26pt; color: #7A1428; margin: 0 0 2mm; }
.toc .toc-sub { color: #52606D; font-size: 9pt; margin-bottom: 7mm; }
.toc-grid { column-count: 2; column-gap: 11mm; }
.toc-entry { display: flex; align-items: baseline; break-inside: avoid; font-size: 8.2pt; line-height: 1.3; margin-bottom: 1.55mm; }
.toc-entry.h2 { margin-left: 4mm; font-size: 7.85pt; color: #3E4C59; }
.toc-entry .num { color: #7A1428; font-weight: 700; min-width: 7mm; }
.toc-entry.h2 .num { min-width: 9mm; font-weight: 400; }
.toc-entry .title { max-width: 62mm; }
.toc-entry .dots { flex: 1; border-bottom: .45pt dotted #A7B1BC; margin: 0 1.2mm; transform: translateY(-.6mm); }
.toc-entry .page { color: #52606D; min-width: 5mm; text-align: right; }
.section { break-before: page; page-break-before: always; }
.section:first-of-type { break-before: auto; page-break-before: auto; }
h1 { font-family: Georgia, serif; font-size: 23pt; line-height: 1.15; color: #7A1428; margin: 0 0 2mm; padding-bottom: 2.2mm; border-bottom: 1.1pt solid #C9A227; break-after: avoid; }
.kicker { color: #C9A227; text-transform: uppercase; letter-spacing: 2pt; font-size: 7.8pt; font-weight: 700; margin-bottom: 1.6mm; }
h2 { font-size: 12.6pt; color: #7A1428; margin: 7mm 0 2.2mm; break-after: avoid; }
p { margin: 0 0 3.2mm; text-align: justify; }
ul, ol { margin: 0 0 3.6mm 0; padding-left: 5mm; }
li { margin-bottom: 1.15mm; }
strong { color: #1F2933; }
code { font-family: "SFMono-Regular", Consolas, monospace; font-size: 8.6pt; background: #F1F3F5; padding: .3mm 1mm; border-radius: .8mm; }
.callout { border: .6pt solid #D9DEE5; border-left: 3.2pt solid #2F4B6E; background: #F2F5F9; border-radius: 1.6mm; padding: 3mm 3.6mm; margin: 4.2mm 0; break-inside: avoid; }
.callout .ct { font-weight: 700; font-size: 9.4pt; margin-bottom: 1.2mm; color: #2F4B6E; }
.callout.tip { border-left-color: #2E7D32; background: #F1F8F2; }
.callout.tip .ct { color: #2E7D32; }
.callout.warning { border-left-color: #B3261E; background: #FDF3F1; }
.callout.warning .ct { color: #B3261E; }
.callout.known { border-left-color: #C9A227; background: #FFF9E8; }
.callout.known .ct { color: #8A6A00; }
figure { margin: 4.2mm 0 5.2mm; break-inside: avoid; page-break-inside: avoid; text-align: center; }
figure img { width: 100%; max-height: 214mm; object-fit: contain; border: .5pt solid #D9DEE5; border-radius: 1.4mm; }
figcaption { font-size: 8.2pt; line-height: 1.4; color: #52606D; margin-top: 1.6mm; text-align: center; }
.callouts { font-size: 7.9pt; color: #7A1428; margin-top: .8mm; }
table { width: 100%; border-collapse: collapse; font-size: 8.15pt; margin: 2.5mm 0 5mm; }
thead { display: table-header-group; }
th { background: #7A1428; color: #fff; text-align: left; padding: 2mm 2.2mm; font-size: 7.9pt; letter-spacing: .3pt; }
td { border-bottom: .5pt solid #D9DEE5; padding: 1.75mm 2.2mm; vertical-align: top; }
tbody tr:nth-child(even) td { background: #F8F4F5; }
.table-caption { font-size: 8pt; color: #52606D; margin: -3mm 0 5mm; }
.anchor { font-size: 1px; color: #FFFFFF; }
.legend-note { font-size: 8pt; color: #52606D; margin-top: 1mm; }
"""


def esc(text):
    return html.escape(str(text), quote=False)


def inline(text):
    value = esc(text)
    value = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", value)
    value = re.sub(r"`(.+?)`", r"<code>\1</code>", value)
    value = re.sub(r"\*([^*]+?)\*", r"<em>\1</em>", value)
    return value


def image_src(path):
    return Path(path).resolve().as_uri()


class Tokener:
    def __init__(self):
        self.n = 0
        self.entries = []

    def token(self):
        self.n += 1
        return f"TOCA{self.n}Z"

    def add(self, level, number, title):
        tok = self.token()
        self.entries.append({"level": level, "number": number, "title": title, "token": tok})
        return tok


def build_body(manual, numbers):
    tok = Tokener()
    parts = []
    parts.append('<div class="toc"><div class="kicker">HAU School of Computing</div><h2>Contents</h2>')
    parts.append(f'<div class="toc-sub">{esc(manual["title"])} · Version {content.DOC_VERSION} · {esc(content.DOC_DATE)}</div>')
    parts.append('<div class="toc-grid">')

    # First pass: assign tokens in reading order.
    section_data = []
    for section in manual["sections"]:
        h1_token = tok.add(1, section["number"], section["title"])
        h2_entries = []
        for block in section["blocks"]:
            if block["type"] == "h2":
                number, _, title = block["text"].partition(" ")
                h2_entries.append((number, title.strip(), tok.add(2, number, title.strip())))
        section_data.append((section, h1_token, h2_entries))

    for entry in tok.entries:
        cls = "toc-entry h2" if entry["level"] == 2 else "toc-entry"
        page = numbers.get(entry["token"], "00")
        parts.append(
            f'<div class="{cls}"><span class="num">{esc(entry["number"])}</span>'
            f'<span class="title">{esc(entry["title"])}</span><span class="dots"></span>'
            f'<span class="page">{page}</span></div>'
        )
    parts.append("</div></div><main>")

    fig_no = 0
    for section, h1_token, h2_entries in section_data:
        parts.append('<section class="section">')
        parts.append(f'<div class="kicker">Section {esc(section["number"])}</div>')
        parts.append(f'<h1>{esc(section["number"])}. {esc(section["title"])}<span class="anchor">{h1_token}</span></h1>')
        h2_iter = iter(h2_entries)
        for block in section["blocks"]:
            kind = block["type"]
            if kind == "p":
                parts.append(f"<p>{inline(block['text'])}</p>")
            elif kind == "h2":
                number, title, h2_token = next(h2_iter)
                parts.append(f'<h2>{esc(block["text"])}<span class="anchor">{h2_token}</span></h2>')
            elif kind in ("bullet_list", "numbered_list", "steps"):
                tag = "ol" if kind in ("numbered_list", "steps") else "ul"
                items = "".join(f"<li>{inline(item)}</li>" for item in block["items"])
                parts.append(f"<{tag}>{items}</{tag}>")
            elif kind == "callout":
                variant = block.get("variant", "note")
                parts.append(f'<div class="callout {variant}"><div class="ct">{inline(block["title"])}</div><div>{inline(block["text"])}</div></div>')
            elif kind == "figure":
                fig_no += 1
                for index, part in enumerate(FIGURES[manual["role"]][block["name"]]["parts"], start=1):
                    total = len(FIGURES[manual["role"]][block["name"]]["parts"])
                    caption = block["caption"]
                    if total > 1:
                        caption = f"{caption} (part {index} of {total})"
                    legend = ""
                    if block.get("legend") and FIGURES[manual["role"]][block["name"]]["annotated"]:
                        circles = "①②③④⑤⑥⑦⑧⑨⑩"
                        legend = '<div class="callouts">' + " &nbsp; ".join(
                            f"{circles[i]} {esc(label)}" for i, label in enumerate(block["legend"])
                        ) + "</div>"
                    parts.append(
                        f'<figure><img src="{image_src(part["path"])}" alt="{esc(block["caption"])}">'
                        f'<figcaption><strong>Figure {fig_no}.</strong> {esc(caption)}{legend}</figcaption></figure>'
                    )
            elif kind == "table":
                rows = "".join(
                    "<tr>" + "".join(f"<td>{inline(cell)}</td>" for cell in row) + "</tr>"
                    for row in block["rows"]
                )
                head = "".join(f"<th>{esc(cell)}</th>" for cell in block["headers"])
                parts.append(f'<table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>')
                if block.get("caption"):
                    parts.append(f'<div class="table-caption">{esc(block["caption"])}</div>')
        parts.append("</section>")
    parts.append("</main>")
    return "\n".join(parts)


def build_cover(manual):
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>{CSS}</style></head>
<body>
<div class="cover">
  <div class="band"></div>
  <img class="logo" src="{image_src(LOGO)}" alt="HAU School of Computing logo">
  <div class="eyebrow">Holy Angel University</div>
  <div class="school">School of Computing</div>
  <div class="system">Digital Skills Badging System</div>
  <div class="kind">Role-Based User Manual</div>
  <h1>{esc(manual['title'])}</h1>
  <div class="subtitle">{esc(manual['subtitle'])}</div>
  <div class="rule"></div>
  <div class="meta"><table>
    <tr><td>Prepared for</td><td>{esc(manual['audience'])}</td></tr>
    <tr><td>Application release</td><td>{esc(content.APP_VERSION)} (verified documentation baseline)</td></tr>
    <tr><td>Document version</td><td>{esc(content.DOC_VERSION)}</td></tr>
    <tr><td>Date</td><td>{esc(content.DOC_DATE)}</td></tr>
    <tr><td>Issuer</td><td>{esc(content.ISSUER)}</td></tr>
  </table></div>
  <div class="notice">Controlled documentation · Synthetic demonstration data only · No production student records or credentials are included. Screenshots were captured in an isolated documentation deployment.</div>
</div>
</body></html>"""


def render(html_path, pdf_path):
    subprocess.run(
        ["node", str(ROOT / "source" / "render_pdf.mjs"), str(html_path), str(pdf_path)],
        check=True,
        cwd=ROOT.parents[1],
    )


def find_pages(pdf_path, tokens):
    doc = fitz.open(pdf_path)
    pages = {}
    for index, page in enumerate(doc):
        text = page.get_text("text")
        for token in tokens:
            if token not in pages and token in text:
                pages[token] = index + 2  # cover is page 1
    doc.close()
    return pages


def stamp_and_merge(cover_path, body_path, final_path, manual, toc_entries):
    cover = fitz.open(cover_path)
    body = fitz.open(body_path)
    total = body.page_count + 1
    for index, page in enumerate(body):
        width = page.rect.width
        page.insert_text((48, 30), "HAU SOC BADGING SYSTEM", fontname="hebo", fontsize=7.2, color=(0.478, 0.078, 0.157))
        right = f"{manual['role_label'].upper()} MANUAL"
        text_width = fitz.get_text_length(right, fontname="hebo", fontsize=7.2)
        page.insert_text((width - 48 - text_width, 30), right, fontname="hebo", fontsize=7.2, color=(0.478, 0.078, 0.157))
        page.draw_line(fitz.Point(48, 35), fitz.Point(width - 48, 35), color=(0.788, 0.635, 0.153), width=0.8)
        page.draw_line(fitz.Point(48, 35), fitz.Point(148, 35), color=(0.478, 0.078, 0.157), width=2.2)
        page.insert_text((48, page.rect.height - 30), f"Version {content.DOC_VERSION} · {content.DOC_DATE}", fontname="helv", fontsize=7.1, color=(0.322, 0.376, 0.427))
        label = f"Page {index + 2} of {total}"
        label_width = fitz.get_text_length(label, fontname="helv", fontsize=7.1)
        page.insert_text((width - 48 - label_width, page.rect.height - 30), label, fontname="helv", fontsize=7.1, color=(0.322, 0.376, 0.427))
        page.draw_line(fitz.Point(48, page.rect.height - 37), fitz.Point(width - 48, page.rect.height - 37), color=(0.851, 0.871, 0.898), width=0.5)
    out = fitz.open()
    out.insert_pdf(cover)
    out.insert_pdf(body)
    # Outline/bookmarks
    toc = [[1, f"{manual['role_label']} Manual", 1]]
    for entry in toc_entries:
        toc.append([entry["level"], f"{entry['number']} {entry['title']}", entry.get("page", 2)])
    out.set_toc(toc)
    out.set_metadata({
        "title": f"HAU SOC Badging System — {manual['title']}",
        "author": "Holy Angel University — School of Computing",
        "subject": manual["subtitle"],
        "keywords": "badging, credentials, user manual, HAU SOC, " + manual["role_label"].lower(),
        "creator": "HAU SOC Badging System documentation pipeline",
        "producer": "Playwright / PyMuPDF",
    })
    out.save(final_path, garbage=4, deflate=True)
    out.close()
    body.close()
    cover.close()


def main(role):
    manual = content.MANUALS[role]
    work = BUILD / role
    work.mkdir(parents=True, exist_ok=True)
    cover_html = work / "cover.html"
    cover_pdf = work / "cover.pdf"
    body_html = work / "body.html"
    body_pdf = work / "body.pdf"
    cover_html.write_text(build_cover(manual), encoding="utf-8")
    render(cover_html, cover_pdf)

    numbers = {}
    token_order = []
    for attempt in range(3):
        body_html.write_text(
            "<!DOCTYPE html><html><head><meta charset='utf-8'><style>" + CSS + "</style></head><body>"
            + build_body(manual, numbers) + "</body></html>",
            encoding="utf-8",
        )
        render(body_html, body_pdf)
        # Reconstruct token list from the generated HTML to keep order/entries in sync.
        source = body_html.read_text()
        token_order = re.findall(r"TOCA(\d+)Z", source)
        tokens = ["TOCA" + n + "Z" for n in token_order]
        found = find_pages(body_pdf, tokens)
        new_numbers = {tok: str(found.get(tok, 0)) for tok in tokens}
        if new_numbers == numbers:
            break
        numbers = new_numbers

    # Rebuild the TOC entry list with resolved page numbers from the final HTML.
    from html.parser import HTMLParser  # noqa: F401  (kept simple: use content-derived entries)
    entries = []
    for section in manual["sections"]:
        entries.append({"level": 1, "number": section["number"], "title": section["title"]})
        for block in section["blocks"]:
            if block["type"] == "h2":
                number, _, title = block["text"].partition(" ")
                entries.append({"level": 2, "number": number, "title": title.strip()})
    # Map by display order to resolved numbers.
    resolved = [numbers.get("TOCA" + str(i + 1) + "Z", "2") for i in range(len(entries))]
    for entry, page in zip(entries, resolved):
        entry["page"] = int(page) if str(page).isdigit() else 2

    out = ROOT / role / f"HAU-SOC-Badging-System-{manual['role_label']}-Manual-v{content.DOC_VERSION.replace('.', '-')}.pdf"
    stamp_and_merge(cover_pdf, body_pdf, out, manual, entries)
    print(f"wrote {out} ({fitz.open(out).page_count} pages)")


if __name__ == "__main__":
    targets = sys.argv[1:] or ["administrator", "faculty", "student"]
    for role in targets:
        main(role)
