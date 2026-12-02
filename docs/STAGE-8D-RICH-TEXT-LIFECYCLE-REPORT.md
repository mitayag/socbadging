# STAGE-8D RICH TEXT AND BADGE LIFECYCLE REPORT

**Work package:** 8D — Rich Text, Draft Deletion and Approved Badge Editing
**Requirements:** FR-S8-002.1–002.6, FR-S8-003.1–003.6
**Date:** 2 December 2026
**Status:** Implemented and tested with documented advisories.
**Local application:** http://127.0.0.1:3000 (healthy, 26 migrations)

## 1. Implementation

### Rich text authoring and sanitization

- Added a maintained open-source **TipTap 3** editor with `sanitize-html` server-side sanitization.
- Toolbar supports headings, paragraphs, bold, italic, underline, strike, bulleted/numbered lists, nested lists, indentation, alignment, links, tables, text color, highlight, font family, font size, clear formatting, undo/redo and preview.
- Links are restricted to http(s), mailto and root-relative URLs; external links receive `rel="noopener noreferrer"` and `target="_blank"`.
- Scripts, event handlers, iframes, objects, external images, unsafe URLs and unsafe CSS are removed by an allowlist. Allowed styles are limited to color, background color, text alignment and bounded left margin.
- Description, competencies and assessment criteria use the editor in badge creation, proposals and new-version workflows. Class custom badge templates use the same editor.
- Existing plain-text content is preserved and rendered safely. New content is stored as sanitized HTML in existing `Text` columns; no schema migration was required.
- Library and class views use a shared `RichText` renderer. Issued credential snapshots, public verification, email and PDF views receive plain-text projections so portable/signed achievement data remains plain text and backward-compatible.

### Draft deletion

- `deleteBadgeDefinitionDraft` supports owner/Administrator deletion of DRAFT or REJECTED definitions with no approved/pending versions, assignments or materialized templates.
- `deleteBadgeDefinitionVersionDraft` deletes only a DRAFT/REJECTED version when another version remains and the version has no assignment or template references. Approved definitions require an Administrator.
- Deletion is confirmed in the UI, audited (`badge.draft_deleted`, `badge.draft_version_deleted`) and never cascades to credentials, approved versions, templates or audit records.
- Artwork is retained on deletion to avoid breaking any historical or external reference; orphan cleanup is deferred.

### Approved badge editing and version adoption

- Editing an approved badge creates a new draft version; approved versions remain unchanged. Faculty remain unable to modify approved shared definitions; Administrators create the new version.
- New versions follow the existing submit/review/approve workflow, including self-approval denial and audit.
- Class assignments continue to pin their original version. A newly approved version is adopted only through an explicit class action.
- Adoption creates a new template from the approved version, archives the previous template without deleting it, and updates the assignment. Existing credentials, snapshots and signatures are never rewritten.
- Adoption is audited (`badge.assignment_version_adopted`) with previous/new version and template IDs.

## 2. Database

No Stage 8D migration. Rich text uses existing `description`, `competencies`, `assessmentCriteria` and `criteria` columns. Deletion/adoption use existing tables. Local migrations remain 26; production was not changed.

## 3. Tests (actual)

| Gate                                                     | Result                     |
| -------------------------------------------------------- | -------------------------- |
| Format / lint / typecheck                                | PASS                       |
| Unit                                                     | **932 passed / 127 files** |
| Integration (MariaDB)                                    | **184 passed / 30 files**  |
| E2E Stage 8D rich text/draft deletion (desktop + mobile) | **2 passed**               |
| Existing Stage 7 shared-badge E2E regression             | **4 passed**               |
| Production build                                         | PASS                       |

Coverage includes sanitizer XSS/URL/CSS cases, legacy plain text, plain-text projection, draft definition/version deletion eligibility, approved-definition delete blocking, explicit version adoption, old-template preservation and non-newer adoption rejection.

## 4. Acceptance criteria

| Requirement                                          | Result                                        |
| ---------------------------------------------------- | --------------------------------------------- |
| FR-S8-002.1–002.2 editor and toolbar                 | PASS                                          |
| FR-S8-002.3 server-side allowlist sanitation         | PASS (unit + E2E formatting)                  |
| FR-S8-002.4 consistent rendering / plain projections | PASS for library, class, credential/email/PDF |
| FR-S8-002.5 backward compatibility                   | PASS (legacy plain text; no migration)        |
| FR-S8-002.6 open-source dependency                   | PASS (TipTap + sanitize-html, MIT)            |
| FR-S8-003.1–003.2 draft deletion/safety              | PASS                                          |
| FR-S8-003.3–003.4 approved edit/new version          | PASS                                          |
| FR-S8-003.5 safe version adoption                    | PASS (integration; explicit class UI)         |
| FR-S8-003.6 self-approval/audit                      | PASS (existing 8C controls)                   |

## 5. Screenshots

`docs/evidence/stage-8/8d/rich-text-detail-{desktop,mobile}.png` — formatted badge version after approval and draft deletion flow.

## 6. Advisories

- Browser E2E now verifies marks, font family/size, color, highlight, headings, paragraphs, lists, nesting, tables, indentation, alignment, links and preview in the editor, plus saved rich-text rendering in the badge detail.
- Deleted draft artwork remains in local storage by design; no active reference is removed.
- Signed/public credentials intentionally use plain-text achievement descriptions and criteria; rich formatting is an authoring/workspace feature.
- `npm audit --omit=dev` reports pre-existing framework/dependency advisories (including Next.js 16.4.3 and transitive packages). No forced upgrade was applied; resolve in the Stage 8 hardening gate.
- No production migration, deployment, issuance or email occurred.

## 7. Local app and Git

- Local: http://127.0.0.1:3000, health ready, 26 migrations.
- Branch `feature/stage-8-release-2`; no push/merge/tag; production untouched.
