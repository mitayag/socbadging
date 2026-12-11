# HAU SOC Badging System — User Manuals (DOC-01)

Comprehensive, illustrated user manuals for the Holy Angel University School of Computing Digital Skills Badging System.

| Item | Value |
| --- | --- |
| Documentation baseline | Application release **v1.2.4** |
| Document version | **1.0** |
| Date | **11 December 2026** |
| Issuer | Holy Angel University — School of Computing |
| Scope | Documentation only; no application, schema, security, or production changes |
| Data | Synthetic demonstration records captured in an isolated deployment |

## Manuals

| Role | Editable Word | Print-ready PDF | Length |
| --- | --- | --- | --- |
| Administrator | [`administrator/HAU-SOC-Badging-System-Administrator-Manual-v1-0.docx`](administrator/HAU-SOC-Badging-System-Administrator-Manual-v1-0.docx) | [`administrator/HAU-SOC-Badging-System-Administrator-Manual-v1-0.pdf`](administrator/HAU-SOC-Badging-System-Administrator-Manual-v1-0.pdf) | 41 pages |
| Faculty | [`faculty/HAU-SOC-Badging-System-Faculty-Manual-v1-0.docx`](faculty/HAU-SOC-Badging-System-Faculty-Manual-v1-0.docx) | [`faculty/HAU-SOC-Badging-System-Faculty-Manual-v1-0.pdf`](faculty/HAU-SOC-Badging-System-Faculty-Manual-v1-0.pdf) | 41 pages |
| Student | [`student/HAU-SOC-Badging-System-Student-Manual-v1-0.docx`](student/HAU-SOC-Badging-System-Student-Manual-v1-0.docx) | [`student/HAU-SOC-Badging-System-Student-Manual-v1-0.pdf`](student/HAU-SOC-Badging-System-Student-Manual-v1-0.pdf) | 21 pages |

Each manual includes a cover, document-control page, table of contents, role-specific chapters, step-by-step procedures, screenshots, annotated key figures, callouts, troubleshooting tables, requirement traceability, and a glossary. The Word editions are editable; the PDF editions include page numbers and PDF bookmarks.

## Start here

1. Read [`documentation-validation.md`](documentation-validation.md) for the verification results and the known batch-issuance limitation.
2. Use [`feature-inventory.md`](feature-inventory.md) to map requirements and screens to manual sections.
3. Use [`screenshot-manifest.json`](screenshot-manifest.json) for screenshot provenance, dimensions, checksums, annotations, and figure usage.
4. Open the manual for your role.

## Package contents

```text
docs/user-manuals/
├── README.md
├── feature-inventory.md
├── documentation-validation.md
├── screenshot-manifest.json
├── administrator/
│   ├── HAU-SOC-Badging-System-Administrator-Manual-v1-0.docx
│   ├── HAU-SOC-Badging-System-Administrator-Manual-v1-0.pdf
│   └── screenshots/{original,annotated,print}/
├── faculty/
│   ├── HAU-SOC-Badging-System-Faculty-Manual-v1-0.docx
│   ├── HAU-SOC-Badging-System-Faculty-Manual-v1-0.pdf
│   └── screenshots/{original,annotated,print}/
├── student/
│   ├── HAU-SOC-Badging-System-Student-Manual-v1-0.docx
│   ├── HAU-SOC-Badging-System-Student-Manual-v1-0.pdf
│   └── screenshots/{original,annotated,print}/
├── source/
│   ├── content.py
│   ├── annotate.py
│   ├── prepare_figures.py
│   ├── make_manifest.py
│   ├── build_pdf.py
│   ├── build_docx.py
│   └── render_pdf.mjs
└── scripts/                 # Playwright capture provenance; .state/ is gitignored
```

The `screenshots/print/` folders contain derived, split versions of tall screenshots used by the renderers. The `original/` folders are the capture-of-record; `annotated/` contains the numbered-callout variants used in selected figures.

A distributable archive is produced at `docs/user-manuals/HAU-SOC-Badging-System-User-Manuals-v1-0.zip` (about 128 MB). It is intentionally **not tracked by Git** because GitHub rejects individual files over 100 MB; every file inside it is tracked in this folder. Recreate it with:

```bash
cd docs
zip -r -X user-manuals/HAU-SOC-Badging-System-User-Manuals-v1-0.zip user-manuals \
  -x 'user-manuals/HAU-SOC-Badging-System-User-Manuals-v1-0.zip' \
     '*/.DS_Store' '*/__pycache__/*' 'user-manuals/scripts/.state/*'
```

## Verified workflow highlights

- Administrator setup of departments, academic years and terms, course catalog, roles, faculty, staff, and student records.
- Faculty activation, class creation, roster import with mandatory validation preview, and individual welcome-email delivery.
- Rich-text badge design, faculty proposals, administrator approval and publication, shared badge assignment, and version history.
- Individual and multi-student direct issuance, signed credential detail, public verification, downloads, sharing UI, and revocation with reason.
- Student invitation, activation, sign-in, account recovery, badge wallet, public verification, notifications, profile, and help.
- Issuance monitoring, coverage reporting, reminders, audit logs, and backup/issuer settings pages.

## Known limitation

In application release v1.2.4, a **batch commit with more than one ready row** returns the safe message **“This batch could not be completed because batch issuance is unavailable right now.”** No credentials are created and the batch remains `READY`. A single ready row commits successfully. The manuals document the validated preview, the single-row result, and the limitation; direct multi-student issuance is the recommended workaround. Full reproduction evidence and the code-level cause are in [`documentation-validation.md`](documentation-validation.md).

## Data, privacy, and security

- All people, classes, badges, credentials, verification links, and notification examples are **synthetic demonstration records**.
- No production student data, production credentials, real passwords, signing private keys, or production tokens are included.
- Screenshots were captured in an isolated documentation deployment with a dedicated database (`badging_docs`).
- Public verification examples use privacy-limited recipient names (for example, “Diana L.”).
- The manuals do not claim Open Badges certification or 1EdTech conformance. Signing and JSON-LD support are documented as implemented features, not as a certification claim.

## Regenerating the package

The source content is the single source of truth. From the repository root:

```bash
# Python dependencies used for this package
/tmp/docsvenv/bin/python -m pip install python-docx Pillow pymupdf

# 1. Refresh annotated screenshots (optional; originals must exist)
/tmp/docsvenv/bin/python docs/user-manuals/source/annotate.py

# 2. Prepare print variants and figure metadata
/tmp/docsvenv/bin/python docs/user-manuals/source/prepare_figures.py

# 3. Regenerate the screenshot manifest
/tmp/docsvenv/bin/python docs/user-manuals/source/make_manifest.py

# 4. Build the PDFs (requires Node.js + Playwright Chromium)
/tmp/docsvenv/bin/python docs/user-manuals/source/build_pdf.py

# 5. Build the editable Word manuals
/tmp/docsvenv/bin/python docs/user-manuals/source/build_docx.py
```

`build_pdf.py` renders HTML with Playwright, resolves TOC page numbers with PyMuPDF, stamps headers/footers, adds bookmarks, and sets metadata. `build_docx.py` uses python-docx with Word-compatible styles and fields. Rebuilding does not require the application runtime; only the captured screenshots and source files are needed.

## Editing conventions

- Edit prose, procedures, figures, and tables in `source/content.py`; rebuild both formats afterward.
- Keep interface labels in **bold** exactly as deployed. Use single asterisks sparingly for emphasis; both renderers support `**bold**`, `*italic*`, and `` `code` ``.
- Figure blocks reference screenshot IDs without the `.png` extension. Mark a figure `annotated=True` only when the matching file exists in `screenshots/annotated/`; the legend is hidden automatically when no annotated copy is used.
- Keep every screenshot synthetic and free of secrets. Add new screenshots to `original/`, then regenerate the manifest and all outputs.

## Maintenance

When the application changes:

1. Recapture affected screenshots against the new release in an isolated environment.
2. Update `content.py` for changed labels or workflows.
3. Regenerate annotations, print figures, manifest, PDFs, and DOCX files.
4. Update the validation report and version metadata.
5. Re-export the DOCX files to PDF with Word or LibreOffice for a pagination spot check.

Do not silently rewrite historical issued-credential examples after a template change; the manuals describe credential snapshots as preserved history.
