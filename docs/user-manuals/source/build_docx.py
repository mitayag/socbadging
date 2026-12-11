#!/usr/bin/env python3
"""Build the three DOCX manuals from the shared content model."""
import json
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
import content  # noqa: E402

FIGURES = json.loads((ROOT / "source" / "figures.json").read_text())
LOGO = ROOT.parents[1] / "public" / "images" / "hausoclogo.png"
MAROON = RGBColor(0x7A, 0x14, 0x28)
GOLD = RGBColor(0xC9, 0xA2, 0x27)
INK = RGBColor(0x1F, 0x29, 0x33)
MUTED = RGBColor(0x52, 0x60, 0x6D)
MAROON_HEX = "7A1428"
GOLD_HEX = "C9A227"
CIRCLES = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫"


def set_cell_shading(cell, hex_color):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hex_color)
    shd.set(qn("w:val"), "clear")
    tc_pr.append(shd)


def set_cell_border(cell, **edges):
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.find(qn("w:tcBorders"))
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    for edge, values in edges.items():
        element = borders.find(qn(f"w:{edge}"))
        if element is None:
            element = OxmlElement(f"w:{edge}")
            borders.append(element)
        for key, value in values.items():
            element.set(qn(f"w:{key}"), str(value))


def set_paragraph_border(paragraph, edge="bottom", color=GOLD_HEX, size=8, space=4):
    p_pr = paragraph._p.get_or_add_pPr()
    borders = p_pr.find(qn("w:pBdr"))
    if borders is None:
        borders = OxmlElement("w:pBdr")
        p_pr.append(borders)
    element = OxmlElement(f"w:{edge}")
    element.set(qn("w:val"), "single")
    element.set(qn("w:sz"), str(size))
    element.set(qn("w:space"), str(space))
    element.set(qn("w:color"), color)
    borders.append(element)


def style_run(run, font="Calibri", size=None, color=None, bold=None, italic=None):
    run.font.name = font
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font)
    if size:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = color
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def add_inline(paragraph, text, base_size=10.3, color=INK):
    for piece in re.split(r"(\*\*.+?\*\*|`.+?`|\*[^*]+?\*)", text):
        if not piece:
            continue
        if piece.startswith("**") and piece.endswith("**"):
            run = paragraph.add_run(piece[2:-2])
            style_run(run, size=base_size, color=color, bold=True)
            run.font.color.rgb = MAROON
        elif piece.startswith("`") and piece.endswith("`"):
            run = paragraph.add_run(piece[1:-1])
            style_run(run, font="Consolas", size=base_size - 1.2, color=color)
        elif piece.startswith("*") and piece.endswith("*"):
            run = paragraph.add_run(piece[1:-1])
            style_run(run, size=base_size, color=color, italic=True)
        else:
            run = paragraph.add_run(piece)
            style_run(run, size=base_size, color=color)


def add_field(paragraph, instruction):
    run = paragraph.add_run()
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = instruction
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_sep)
    run._r.append(fld_end)



def set_table_width(table, cm):
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:type"), "dxa")
    tbl_w.set(qn("w:w"), str(int(cm * 567)))

def configure_styles(doc):
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")
    normal.font.size = Pt(10.3)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.14
    h1 = doc.styles["Heading 1"]
    h1.font.name = "Georgia"
    h1._element.rPr.rFonts.set(qn("w:eastAsia"), "Georgia")
    h1.font.size = Pt(20)
    h1.font.bold = True
    h1.font.color.rgb = MAROON
    h1.paragraph_format.space_before = Pt(0)
    h1.paragraph_format.space_after = Pt(6)
    h1.paragraph_format.keep_with_next = True
    h2 = doc.styles["Heading 2"]
    h2.font.name = "Calibri"
    h2.font.size = Pt(12.8)
    h2.font.bold = True
    h2.font.color.rgb = MAROON
    h2.paragraph_format.space_before = Pt(12)
    h2.paragraph_format.space_after = Pt(4)
    h2.paragraph_format.keep_with_next = True


def configure_page(doc, manual):
    section = doc.sections[0]
    section.page_height = Cm(29.7)
    section.page_width = Cm(21.0)
    section.top_margin = Cm(2.15)
    section.bottom_margin = Cm(1.95)
    section.left_margin = Cm(2.05)
    section.right_margin = Cm(2.05)
    section.header_distance = Cm(0.95)
    section.footer_distance = Cm(0.9)
    section.different_first_page_header_footer = True

    header = section.header
    hp = header.paragraphs[0]
    hp.text = ""
    hp.paragraph_format.tab_stops.add_tab_stop(Cm(16.9), alignment=2)
    left = hp.add_run("HAU SOC BADGING SYSTEM")
    style_run(left, size=7.4, color=MAROON, bold=True)
    right = hp.add_run("\t" + manual["role_label"].upper() + " MANUAL")
    style_run(right, size=7.4, color=MAROON, bold=True)
    set_paragraph_border(hp, "bottom", GOLD_HEX, 6, 3)
    hp.paragraph_format.space_after = Pt(2)

    footer = section.footer
    fp = footer.paragraphs[0]
    fp.text = ""
    fp.paragraph_format.tab_stops.add_tab_stop(Cm(16.9), alignment=2)
    left = fp.add_run(f"Version {content.DOC_VERSION} · {content.DOC_DATE}")
    style_run(left, size=7.1, color=MUTED)
    fp.add_run("\t")
    right = fp.add_run("Page ")
    style_run(right, size=7.1, color=MUTED)
    add_field(fp, "PAGE")
    of = fp.add_run(" of ")
    style_run(of, size=7.1, color=MUTED)
    add_field(fp, "NUMPAGES")
    set_paragraph_border(fp, "top", "D9DEE5", 4, 3)
    fp.paragraph_format.space_before = Pt(2)


def add_cover(doc, manual):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(10)
    p.add_run().add_picture(str(LOGO), width=Cm(3.2))
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(16)
    run = p.add_run("HOLY ANGEL UNIVERSITY")
    style_run(run, size=9.5, color=GOLD, bold=True)
    run.font.all_caps = True
    p = doc.add_paragraph()
    run = p.add_run("School of Computing")
    style_run(run, font="Georgia", size=22, color=MAROON, bold=True)
    p = doc.add_paragraph()
    run = p.add_run("Digital Skills Badging System")
    style_run(run, size=11.5, color=INK)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(48)
    run = p.add_run("ROLE-BASED USER MANUAL")
    style_run(run, size=9, color=GOLD, bold=True)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(4)
    run = p.add_run(manual["title"])
    style_run(run, font="Georgia", size=34, color=INK, bold=True)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    run = p.add_run(manual["subtitle"])
    style_run(run, size=14, color=MUTED)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    set_paragraph_border(p, "bottom", GOLD_HEX, 16, 1)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(28)

    meta = doc.add_table(rows=5, cols=2)
    meta.alignment = WD_TABLE_ALIGNMENT.LEFT
    meta.autofit = False
    set_table_width(meta, 16.6)
    meta.columns[0].width = Cm(4.2)
    meta.columns[1].width = Cm(12.4)
    rows = [
        ("PREPARED FOR", manual["audience"]),
        ("APPLICATION RELEASE", f"{content.APP_VERSION} (verified documentation baseline)"),
        ("DOCUMENT VERSION", content.DOC_VERSION),
        ("DATE", content.DOC_DATE),
        ("ISSUER", content.ISSUER),
    ]
    for row, (label, value) in zip(meta.rows, rows):
        row.cells[0].width = Cm(4.2)
        row.cells[1].width = Cm(12.4)
        cp = row.cells[0].paragraphs[0]
        run = cp.add_run(label)
        style_run(run, size=7.4, color=MAROON, bold=True)
        cp.paragraph_format.space_after = Pt(3)
        vp = row.cells[1].paragraphs[0]
        run = vp.add_run(value)
        style_run(run, size=8.8, color=INK)
        vp.paragraph_format.space_after = Pt(3)
        for cell in row.cells:
            set_cell_border(cell, bottom={"val": "single", "sz": "4", "color": "D9DEE5"})

    notice = doc.add_table(rows=1, cols=1)
    set_table_width(notice, 16.6)
    cell = notice.rows[0].cells[0]
    cell.width = Cm(16.6)
    set_cell_shading(cell, "F7F3F4")
    set_cell_border(cell, left={"val": "single", "sz": "18", "color": MAROON_HEX})
    cp = cell.paragraphs[0]
    run = cp.add_run("Controlled documentation · Synthetic demonstration data only. ")
    style_run(run, size=7.8, color=MUTED, bold=True)
    run = cp.add_run("No production student records, passwords, or real credentials are included. Screenshots were captured in an isolated documentation deployment.")
    style_run(run, size=7.8, color=MUTED)
    doc.add_page_break()


def add_document_control(doc, manual):
    p = doc.add_paragraph()
    run = p.add_run("DOCUMENT CONTROL")
    style_run(run, size=8.2, color=GOLD, bold=True)
    p = doc.add_paragraph()
    run = p.add_run("About this manual")
    style_run(run, font="Georgia", size=20, color=MAROON, bold=True)
    set_paragraph_border(p, "bottom", GOLD_HEX, 8, 4)
    p = doc.add_paragraph()
    add_inline(p, f"This {manual['role_label'].lower()} manual is part of the DOC-01 documentation package for the HAU SOC Digital Skills Badging System. It was prepared against application release {content.APP_VERSION} and verified in an isolated environment with synthetic data. Interface labels follow the deployed user interface; where a known limitation exists it is called out explicitly.")
    table = doc.add_table(rows=4, cols=3)
    table.style = "Table Grid"
    headers = ["Version", "Date", "Summary"]
    for i, text in enumerate(headers):
        cell = table.rows[0].cells[i]
        set_cell_shading(cell, MAROON_HEX)
        run = cell.paragraphs[0].add_run(text)
        style_run(run, size=8.3, color=RGBColor(255, 255, 255), bold=True)
    rows = [
        ("1.0", content.DOC_DATE, "Initial verified manual for release v1.2.4."),
        ("", "", "Documentation-only package; no application or production changes."),
        ("", "", "Screenshots use synthetic demonstration records."),
    ]
    for row, values in zip(table.rows[1:], rows):
        for i, text in enumerate(values):
            run = row.cells[i].paragraphs[0].add_run(text)
            style_run(run, size=8.2, color=INK)

    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12)
    run = p.add_run("How to use this manual")
    style_run(run, size=11.5, color=MAROON, bold=True)
    p = doc.add_paragraph()
    add_inline(p, "Follow the sections in order when setting up the institution for the first time. For day-to-day work, use the contents list or Word's Navigation Pane (View → Navigation Pane) to jump to a heading. Bold interface labels match the deployed system. Figures include captions; annotated figures use numbered callouts explained beneath the image.")
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    run = p.add_run("Scope and limitations")
    style_run(run, size=11.5, color=MAROON, bold=True)
    p = doc.add_paragraph()
    add_inline(p, "This manual documents the verified user interface and safe operational workflows. It does not replace institutional policy, data-protection rules, or the official release notes. Features that were visible but not exercised end to end are identified in the documentation validation report. Known limitations are called out in the relevant section and summarized in the validation report.")
    p = doc.add_paragraph()
    run = p.add_run("Related package documents")
    style_run(run, size=11.5, color=MAROON, bold=True)
    for item in [
        "README.md — package guide and regeneration commands.",
        "feature-inventory.md — requirement and screen coverage.",
        "screenshot-manifest.json — provenance, dimensions, and checksums.",
        "documentation-validation.md — verification results, defects, and exclusions.",
    ]:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.space_after = Pt(1)
        run = p.add_run(item)
        style_run(run, size=9.4, color=INK)
    doc.add_page_break()
    p = doc.add_paragraph()
    run = p.add_run("Contents")
    style_run(run, font="Georgia", size=17, color=MAROON, bold=True)
    set_paragraph_border(p, "bottom", GOLD_HEX, 6, 3)
    for section in manual["sections"]:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(3)
        p.paragraph_format.space_after = Pt(1)
        run = p.add_run(f"{section['number']}  {section['title']}")
        style_run(run, size=9.8, color=MAROON, bold=True)
        for block in section["blocks"]:
            if block["type"] == "h2":
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.55)
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.space_after = Pt(0)
                run = p.add_run(block["text"])
                style_run(run, size=8.8, color=MUTED)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    run = p.add_run("The PDF edition includes page numbers in its table of contents. Word page numbers depend on your fonts and printer; use the Navigation Pane for precise jumps.")
    style_run(run, size=8, color=MUTED, italic=True)
    doc.add_page_break()


def add_callout(doc, block):
    variants = {
        "note": ("F2F5F9", "2F4B6E", RGBColor(0x2F, 0x4B, 0x6E)),
        "tip": ("F1F8F2", "2E7D32", RGBColor(0x2E, 0x7D, 0x32)),
        "warning": ("FDF3F1", "B3261E", RGBColor(0xB3, 0x26, 0x1E)),
        "known": ("FFF9E8", "C9A227", RGBColor(0x8A, 0x6A, 0x00)),
    }
    fill, border, title_color = variants.get(block.get("variant", "note"), variants["note"])
    table = doc.add_table(rows=1, cols=1)
    cell = table.rows[0].cells[0]
    set_cell_shading(cell, fill)
    set_cell_border(cell, left={"val": "single", "sz": "22", "color": border},
                    top={"val": "single", "sz": "4", "color": "D9DEE5"},
                    bottom={"val": "single", "sz": "4", "color": "D9DEE5"},
                    right={"val": "single", "sz": "4", "color": "D9DEE5"})
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(1)
    run = p.add_run(block["title"])
    style_run(run, size=9.3, color=title_color, bold=True)
    p = cell.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    add_inline(p, block["text"], base_size=9.1)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(0)
    spacer.paragraph_format.line_spacing = 0.6


def add_table(doc, block):
    table = doc.add_table(rows=1, cols=len(block["headers"]))
    table.style = "Table Grid"
    table.autofit = True
    header = table.rows[0]
    for i, text in enumerate(block["headers"]):
        cell = header.cells[i]
        set_cell_shading(cell, MAROON_HEX)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(1)
        run = p.add_run(text)
        style_run(run, size=7.9, color=RGBColor(255, 255, 255), bold=True)
    for r_index, row in enumerate(block["rows"]):
        cells = table.add_row().cells
        for i, value in enumerate(row):
            if r_index % 2 == 1:
                set_cell_shading(cells[i], "F8F4F5")
            p = cells[i].paragraphs[0]
            p.paragraph_format.space_after = Pt(1)
            add_inline(p, str(value), base_size=8.2)
    if block.get("caption"):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(2)
        run = p.add_run(block["caption"])
        style_run(run, size=7.8, color=MUTED, italic=True)


def add_figure(doc, manual, block, fig_no):
    data = FIGURES[manual["role"]][block["name"]]
    parts = data["parts"]
    for index, part in enumerate(parts, start=1):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(6)
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.keep_with_next = True
        width = Cm(16.8)
        height = width * part["height"] / part["width"]
        if height > Cm(19.6):
            height = Cm(19.6)
            width = height * part["width"] / part["height"]
        p.add_run().add_picture(part["path"], width=width)
        caption = block["caption"]
        if len(parts) > 1:
            caption = f"{caption} (part {index} of {len(parts)})"
        cp = doc.add_paragraph()
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp.paragraph_format.space_after = Pt(2)
        run = cp.add_run(f"Figure {fig_no}. ")
        style_run(run, size=8.2, color=MAROON, bold=True)
        run = cp.add_run(caption)
        style_run(run, size=8.2, color=MUTED)
        if block.get("legend") and data["annotated"]:
            lp = doc.add_paragraph()
            lp.alignment = WD_ALIGN_PARAGRAPH.CENTER
            lp.paragraph_format.space_after = Pt(4)
            run = lp.add_run(" · ".join(f"{CIRCLES[i]} {label}" for i, label in enumerate(block["legend"])))
            style_run(run, size=7.8, color=MAROON)


def add_section(doc, manual, section, fig_no):
    if fig_no > 0 or section["number"] != "1":
        doc.add_page_break()
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    run = p.add_run(f"SECTION {section['number']}")
    style_run(run, size=8, color=GOLD, bold=True)
    h = doc.add_heading(f"{section['number']}. {section['title']}", level=1)
    set_paragraph_border(h, "bottom", GOLD_HEX, 10, 5)
    for block in section["blocks"]:
        kind = block["type"]
        if kind == "p":
            p = doc.add_paragraph()
            add_inline(p, block["text"])
        elif kind == "h2":
            doc.add_heading(block["text"], level=2)
        elif kind == "bullet_list":
            for item in block["items"]:
                p = doc.add_paragraph(style="List Bullet")
                p.paragraph_format.space_after = Pt(2)
                add_inline(p, item)
        elif kind in ("numbered_list", "steps"):
            for i, item in enumerate(block["items"], start=1):
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.7)
                p.paragraph_format.first_line_indent = Cm(-0.7)
                p.paragraph_format.space_after = Pt(2.5)
                run = p.add_run(f"{i}.  ")
                style_run(run, size=10.1, color=MAROON, bold=True)
                add_inline(p, item)
        elif kind == "callout":
            add_callout(doc, block)
        elif kind == "figure":
            fig_no += 1
            add_figure(doc, manual, block, fig_no)
        elif kind == "table":
            add_table(doc, block)
            spacer = doc.add_paragraph()
            spacer.paragraph_format.space_after = Pt(0)
            spacer.paragraph_format.line_spacing = 0.6
    return fig_no


def build(role):
    manual = content.MANUALS[role]
    doc = Document()
    configure_styles(doc)
    configure_page(doc, manual)
    add_cover(doc, manual)
    add_document_control(doc, manual)
    fig_no = 0
    for section in manual["sections"]:
        fig_no = add_section(doc, manual, section, fig_no)
    out = ROOT / role / f"HAU-SOC-Badging-System-{manual['role_label']}-Manual-v{content.DOC_VERSION.replace('.', '-')}.docx"
    doc.save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    targets = sys.argv[1:] or ["administrator", "faculty", "student"]
    for role in targets:
        build(role)
