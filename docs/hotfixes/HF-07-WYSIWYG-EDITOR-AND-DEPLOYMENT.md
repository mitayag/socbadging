# HF-07 — WYSIWYG Editor Improvement and Consolidated v1.2.2 Deployment

**Classification:** HF-06 AND HF-07 COMPLETE WITH ADVISORIES — v1.2.2 DEPLOYED — OWNER ACCEPTANCE PENDING
**Date:** 2026-12-09
**Branch:** `hotfix/badge-form-wysiwyg`
**Production baseline:** v1.2.1 — `1386909`
**HF-06 implementation:** `43242dc`
**HF-07 implementation:** `3ffd302`
**Deployed commit:** `3ffd30255cc56716b9c23c192282cb778e0914e3`
**Release:** v1.2.2 — https://github.com/mitayag/socbadging/releases/tag/v1.2.2
**Production:** https://socbadging.hausoc.org
**Elapsed execution:** approximately 31 minutes

## 1. HF-06 final acceptance

HF-06 was preserved without change:

- Create Badge Template remains the authoritative form reference.
- Propose a Badge uses Associated Course, Name, Description, Criteria, Skills, Alignment Name,
  Alignment URL, Expiration Days (Optional) and Badge Artwork.
- Grading Period, Issuing Institution and Competencies remain removed from proposal forms.
- Alignment values persist in `metadata_json.alignment`; legacy metadata is preserved.
- The searchable Associated Course selector and HF-05 Class/Course Code separation are unchanged.

HF-06 desktop and mobile Playwright coverage passed against the HF-07 build.

## 2. HF-07 final acceptance

The shared rich-text editor was upgraded in place using the existing Tiptap v3 library and
extensions. No new editor library, badge field, workflow or permission was introduced.

Implementation:

- Icon-based compact toolbar with neutral background, grouped controls, accessible labels,
  tooltips, active indicators and responsive wrapping.
- Font family, font size, font color and highlight color controls with presets and custom color.
- Bold, italic, underline, strikethrough, H1/H2/H3, bulleted/numbered lists, indent/outdent,
  nest/unnest, left/center/right/justify alignment.
- Hyperlink insertion/editing, table insertion and in-table add/delete row, column and table.
- Clear formatting, undo, redo and the retained Preview function.
- Active toolbar state reflects the formatting at the current selection.
- Description and Criteria share the improved editor in Create/Edit Template, Propose a Badge,
  Edit Badge Proposal, new badge versions and class badge forms.

Font size and color are applied immediately inside the editing area, before typing, and to mixed
ranges within one paragraph. Verified for selected text, persisted content and the toolbar state.

## 3. Validation results

| Gate                          | Result                                                               |
| ----------------------------- | -------------------------------------------------------------------- |
| Prettier                      | Pass                                                                 |
| ESLint                        | Pass (`--max-warnings=0`)                                            |
| TypeScript                    | Pass                                                                 |
| Production build              | Pass (Next.js 16.4.6)                                                |
| Unit tests                    | 156 files, 1118 tests passed                                         |
| Targeted integration          | 5 files, 26 tests passed                                             |
| Targeted Playwright           | 36 passes: 10 editor/form + 8 Stage 7 + 8 v1.1.2 + 10 isolated HF-04 |
| GitHub Quality CI (`3ffd302`) | Success — run `48207600041`                                          |
| Database migrations           | 43 (unchanged)                                                       |

Playwright coverage included immediate WYSIWYG font size/color, toolbar state reflection,
save/reopen persistence, approval/publication persistence, highlight, headings, lists, nested
lists, alignment, links, tables, clear formatting, preview, clear/reformat and no mobile
horizontal overflow. One combined-run HF-04 case failed from cross-spec fixture pollution; the
isolated HF-04 rerun passed 10/10. This was test-fixture isolation, not a product defect.

## 4. Sanitization and persistence

Server-side `sanitizeRichText` remains enforced. Unit tests confirm that font family, font size,
font color, highlight, headings, lists, indentation, alignment, links and tables survive; scripts,
event handlers, embedded content, unsafe URLs, executable CSS and stored XSS payloads are removed.
No CSP or sanitization rule was weakened.

Formatted Description and Criteria content was verified through template creation, proposal
creation, draft editing, save/reopen, submission, approval and published rendering on desktop and
mobile. Legacy plain-text content still loads through `plainTextToHtml`.

## 5. Production safety and deployment

- Encrypted backup `backup-2026-12-09T01-48-34-857Z-177f2e57.enc` created before the change.
- SHA-256 `c93dc059f4f502941d9ade0e395f3040f3d3da95039955879b0bac1c5db9188f`; verification
  `verified: true`, 22 media entries.
- Isolated restore drill into `hau-soc-badging-drill` matched every count and fingerprint.
  The backup-agent HTTP drill endpoint returned a generic error because the systemd unit uses
  `PrivateTmp=true`, which hides its temp payload from Docker bind mounts; the same approved
  restore scripts and artifact were executed directly and completed successfully.
- Only the web service was replaced. Worker, database, signer, media, secrets, signing keys,
  SMTP and reverse-proxy configuration were untouched.
- Web image `hau-soc-badging-web:v1.2.2-3ffd302`; worker remains `v1.2.1-1386909`; signer remains
  `v1.1.0-b73dfbd`; database remains MariaDB 11.8.
- Rollback images v1.2.0 and v1.2.1 were preserved.

## 6. Production verification

| Check                                   | Result                        |
| --------------------------------------- | ----------------------------- |
| Public HTTPS `/api/health`              | 200, readiness `ready`        |
| Database readiness                      | ready                         |
| Signer readiness                        | ready                         |
| Worker heartbeat                        | fresh, unchanged image        |
| Backup agent                            | ready                         |
| Public credential API and page          | 200, signed credential intact |
| Login page                              | 200                           |
| Deployed web bundle contains new editor | confirmed in built chunks     |

Historical credential fingerprints before and after deployment are identical:

| Fingerprint           | Value                              |
| --------------------- | ---------------------------------- |
| Issuances             | `69fd52c8ce9286b7112849df53406eb2` |
| User credentials      | `f981cc2f71a96497bd5c14df3ec7efc3` |
| Enrollments           | `ecff57031951a614e271edf8d6d23510` |
| Class IDs             | `253806b00eefcab1b1a0a214a53192d3` |
| Badge definitions     | `d70580de2ba6dc02649ea245efa01393` |
| Badge versions        | `fbc938341708ca79ff3682d96e93cf8d` |
| Signing key ID/status | `cmw3a5v7k00000jmg13bywo4h:ACTIVE` |

All counts and fingerprints were identical between baseline, drill and post-deployment.

## 7. Remaining advisories

1. Authenticated production UI acceptance (Administrator and Faculty create/propose/edit) remains
   pending because no approved active production test credentials were available. The personal
   administrator reset credential was not used and no test account was created. Desktop and mobile
   authenticated flows passed locally against the release candidate.
2. The backup-agent HTTP drill endpoint fails under `PrivateTmp=true`; direct execution of the same
   restore scripts succeeds. Pre-existing operational limitation, not introduced by HF-07.
3. Off-site backup replication remains unconfigured (pre-existing).
4. Pre-existing signer key display name `staging-2026-11` is unchanged; key custody was not altered.
5. HF-05 legacy advisories (placeholder `6ADET` title, unresolved class codes) remain unchanged.

## 8. Requirement mapping

- **FR-009** Badge criteria and skill/alignment metadata: improved editor, persistence preserved.
- **FR-024/FR-025** Course association and badge content: HF-06 form preserved.
- **FR-026** Approval/versioning: unchanged and regression-tested.
- **FR-027/FR-028** Assignment/governance: unchanged and regression-tested.
