# HF-06 — Badge Form Content and Label Standardization

**Classification:** HF-06 COMPLETE — LOCAL VALIDATION PASSED — NOT DEPLOYED
**Branch:** `hotfix/badge-form-wysiwyg`
**Baseline:** HF-05 / v1.2.1 (`1386909`), branch tip `7a9f311`
**Implementation commit:** `43242dc`
**Date:** 2026-12-09
**Production:** https://socbadging.hausoc.org — **not modified or deployed**

## 1. Baseline verification

- Production tag `v1.2.1` resolves to `1386909` (HF-05 implementation).
- HF-05 deployment records are `a1bd63f` and `7a9f311`; HF-05 is recorded as
  `COMPLETE WITH ADVISORIES — v1.2.1 DEPLOYED`.
- The working tree was clean before branching.
- HF-06 was branched from the verified HF-05 baseline
  (`hotfix/consolidated-class-academic-catalog` @ `7a9f311`).
- Evidence: `docs/evidence/hotfixes/HF-06/baseline.txt`.

## 2. Fields corrected

The Create Badge Template form was treated as authoritative. The proposal form now uses the
same content fields, input types and validation behaviour:

1. Associated Course (searchable `CourseCombobox`; the only proposal-specific field)
2. Name
3. Description (rich text, full width)
4. Criteria (rich text, full width)
5. Skills, Comma-Separated
6. Alignment Name
7. Alignment URL
8. Expiration Days (Optional)
9. Badge Artwork

Associated Course keeps the HF-05 centralized Course association and the existing
server-side eligibility check. Individual Class Codes remain separate from Course Codes.

## 3. Labels standardized

| Previous proposal label  | Standardized label         |
| ------------------------ | -------------------------- |
| Badge Name               | Name                       |
| Assessment Criteria      | Criteria                   |
| Validity Period (Days)   | Expiration Days (Optional) |
| Skills (comma-separated) | Skills, Comma-Separated    |

`Alignment Name` and `Alignment URL` were added and use the same optional/URL validation as
the badge template form. The Details view now labels validity as `Expiration Days` and
version history uses `Criteria`.

## 4. Interface fields removed

Removed from proposal creation and editing forms only:

- Grading Period
- Issuing Institution
- Competencies

No database column or stored value was deleted. Legacy metadata is not displayed as an
editable proposal field but remains stored and is preserved on save.

## 5. Legacy metadata preservation

- `BadgeDefinitionVersion.competencies`, `grading_period` and `issuing_institution` are
  preserved unchanged when editing an existing draft or rejected proposal.
- Creating a new version carries forward the previous version's legacy competency,
  grading-period and issuer values instead of inventing new values.
- New proposals store an empty competency value (no fabricated competency) and use the
  authoritative issuer configuration for the required internal issuer column.
- `metadata_json` is merged rather than replaced. Unknown legacy metadata keys survive a
  save; only the form-managed `skills` and `alignment` entries are updated.
- Verified by `badge-draft-edit.integration.test.ts` using a synthetic legacy record with
  `legacyFlag`, legacy competencies, grading period and issuer values.

## 6. Alignment field persistence

- Alignment Name and Alignment URL are stored in `metadata_json.alignment`.
- The existing issuance path already reads `metadata.alignment` and emits it in signed
  credential snapshots, so no credential schema or workflow change was needed.
- Alignment values are populated correctly when editing an existing proposal, including
  legacy `{ targetName, targetUrl }` shapes.
- Verified by integration assertions and Playwright create/edit checks.

## 7. Workflow regression results

No workflow, permission, approval, publication, versioning, issuance, revocation or
credential-payload logic was changed.

| Check                                      | Result                                          |
| ------------------------------------------ | ----------------------------------------------- |
| Existing proposal submission               | Pass (HF-06 Playwright)                         |
| Approval and publication                   | Pass (Stage 7 shared badge regression)          |
| Associated Course search and authorization | Pass (HF-04 desktop/mobile)                     |
| Description/Criteria rich text             | Pass (Stage 8D rich text)                       |
| Draft editing and artwork retention        | Pass (v1.1.2, HF-06 Playwright)                 |
| Historical credentials                     | Unchanged; no issuance code or payload modified |

## 8. Migration decision

**No migration required.** `prisma/schema.prisma` is unchanged and the migration count
remains 43. The existing version columns and metadata JSON are sufficient.
Evidence: `docs/evidence/hotfixes/HF-06/migration-decision.txt`.

## 9. Test counts

| Gate                                 | Result                       |
| ------------------------------------ | ---------------------------- |
| Format / lint / typecheck            | Pass                         |
| Production build                     | Pass                         |
| Unit tests                           | 156 files, 1116 tests passed |
| Targeted integration tests           | 5 files, 26 tests passed     |
| Playwright HF-06                     | 2 passed (desktop, mobile)   |
| Targeted existing Playwright desktop | 15 passed                    |
| Targeted existing Playwright mobile  | 9 passed                     |

Databases were isolated (`badging_hf06_test`, `badging_hf06_e2e`) and disposable. One
Stage 8D fixture needed a longer Criteria sample to satisfy the shared 10-character minimum;
the corrected rerun passed. Full details: `docs/evidence/hotfixes/HF-06/test-results.txt`.

## 10. Git and evidence

- Implementation commit: `43242dc` — `feat(hf06): standardize badge proposal form and labels`
- Branch: `hotfix/badge-form-wysiwyg` (pushed after documentation commit)
- Report: `docs/hotfixes/HF-06-BADGE-FORM-STANDARDIZATION.md`
- Evidence: `docs/evidence/hotfixes/HF-06/`

### Screenshots

- `proposal-form-desktop.png` / `proposal-form-mobile.png`
- `edit-proposal-desktop.png` / `edit-proposal-mobile.png`
- `proposal-submitted-desktop.png` / `proposal-submitted-mobile.png`

## 11. Requirement mapping

- **FR-009** Badge criteria and optional skill/alignment metadata: form and persistence aligned.
- **FR-024/FR-025** Centralized course association and badge definition content: proposal form
  standardized without merging entities.
- **FR-026** Approval/versioning: unchanged and regression-tested.
- **FR-027/FR-028** Shared badge assignment and governance: unchanged and regression-tested.

## 12. Final classification

**HF-06 COMPLETE — LOCAL VALIDATION PASSED — NOT DEPLOYED**

Deployment remains gated on HF-07 and combined validation. No production endpoint, database,
container, tag or release was modified.
