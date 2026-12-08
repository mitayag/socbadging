# HF-02 — Academic Year Validation Correction

**Status:** HF-02 COMPLETE — LOCAL VALIDATION PASSED — NOT DEPLOYED
**Branch:** `hotfix/consolidated-class-academic-catalog`
**Baseline:** v1.1.14 production code `bd0af0e`
**HF-01 implementation:** `c2b2224`
**HF-01 documentation:** `8eaef58`
**Date:** 2026-12-08
**Production:** https://socbadging.hausoc.org — **not modified**

## 1. Confirmed root cause

The Edit Class dialog rendered the academic year pattern from a double-escaped JSX string
attribute:

```tsx
pattern = "\\d{4}-\\d{4}";
```

JSX string attributes do not process backslash escapes, so the browser received
`\\d{4}-\\d{4}`. That regular expression expects literal backslashes instead of digits, so
the valid value `2026-2027` produced `validity.patternMismatch = true` and the browser message
"Please match the requested format."

The Create Class input used a single backslash (`pattern="\d{4}-\d{4}"`), which is why the
defect appeared only when editing. Reproduction details are recorded in
`docs/evidence/hotfixes/HF-02/root-cause-reproduction.txt`.

## 2. Files and components corrected

- `src/modules/classes/academic-year.ts` — new shared parser/validator/normalizer.
- `src/components/classes/academic-year-field.tsx` — reusable client field with inline
  validation feedback and custom validity.
- `src/app/classes/page.tsx` — Create Class uses the shared field.
- `src/components/classes/class-row-actions.tsx` — Edit Class uses the shared field; the
  defective double-escaped pattern is removed.
- `src/modules/classes/services/class-service.ts` — server schema normalizes/validates with
  the shared module.
- `src/app/globals.css` — inline field-error styling only.
- Targeted tests and the HF-01 integration regression suite.

## 3. Shared academic year validation rules

Canonical format: `YYYY-YYYY`, two consecutive four-digit years.

| Input                      | Result            |
| -------------------------- | ----------------- |
| `2026-2027`                | Accept            |
| `2027-2028`                | Accept            |
| `2026–2027` (en dash)      | Accept, normalize |
| `2026 - 2027` (whitespace) | Accept, normalize |
| `2026—2027` (em dash)      | Accept, normalize |
| `2026-2028`                | Reject            |
| `2027-2026`                | Reject            |
| `2026`                     | Reject            |
| `26-27`                    | Reject            |
| Alphabetic values          | Reject            |
| Empty required value       | Reject            |

Accepted separators and surrounding whitespace normalize to `YYYY-YYYY`. The same module is
used by the client and the server; native HTML pattern matching is not the sole validation.
The operator message is: "Enter two consecutive four-digit years, such as 2026-2027."

`src/modules/classes/academic-year.ts` is intentionally free of server-only imports so HF-03
can reuse it for centralized academic year and term controls.

## 4. Defect reproduction and correction

- Pre-fix rendered pattern: `\\d{4}-\\d{4}`; `new RegExp(pattern).test("2026-2027")` was
  `false`.
- Post-fix rendered pattern contains a single `\d`; Chromium `patternMismatch` is `false` and
  `checkValidity()` is `true` for `2026-2027`.
- The field now also surfaces the shared message inline and via custom validity for
  nonconsecutive, reversed, incomplete, or invalid-character values.

## 5. Create Class validation results

- `2026-2027` and `2027-2028` create successfully.
- En dash, em dash, and whitespace variants create successfully and persist as `2026-2027`.
- Invalid values are rejected client-side with the shared message and server-side even when
  the client is bypassed.

## 6. Edit Class validation results

- The reported synthetic equivalent (`2019` / `6IMAN` / `CS201` / `First Semester` /
  `2026-2027`) opens, validates, and saves successfully at desktop and mobile widths.
- Editing unrelated class information (title) with a valid academic year saves normally.
- `2026-2028` shows the shared message and does not submit; correcting it to an en dash value
  normalizes to `2026-2027` and saves.
- Class ID, owner, course code, creation time, and academic term remain unchanged.
- Soft-deleted classes remain non-editable per HF-01 lifecycle policy.

## 7. Historical data compatibility findings

Read-only inspection of the authorized local development database found 37 class rows, all
with the canonical `2026-2027` value: no whitespace, dash-separator, incomplete, reversed, or
nonconsecutive variants. No ambiguous year values were silently changed. Term strings include
legacy/shorthand values (`First`, `1ST SEMESTER`, `Automated`, `Controlled Acceptance`) that
must be handled explicitly in HF-03. Details:
`docs/evidence/hotfixes/HF-02/legacy-academic-year-compatibility.md`.

No bulk rewrite was performed and no credential payload or signature was modified.

## 8. Desktop and mobile browser results

Playwright ran the real rendered form and submission at desktop and iPhone 13 mobile
viewports. Both passed; dialog bounds stayed inside the viewport and horizontal overflow was
zero. Screenshots are stored in `docs/evidence/hotfixes/HF-02/`.

## 9. Targeted test counts

- Unit: **5 files / 47 tests passed**.
- Integration (isolated MariaDB): **2 files / 24 tests passed** (16 HF-02 + 8 HF-01).
- Playwright: **2 passed** (desktop + mobile).
- `npm run format`, `npm run lint`, `npm run typecheck`, and `npm run build`: passed.

## 10. HF-01 regression results

The HF-01 integration suite (8 tests) and lifecycle unit suite (10 tests) passed, covering
active-only listing, archived navigation, archive/restore, deletion eligibility with
ACTIVE/REVOKED/EXPIRED issuance, soft-delete exclusion, record preservation, concurrency,
and authorization boundaries. The HF-02 Playwright flow also archived and deleted its
synthetic class successfully.

## 11. Database migration decision

No additional migration was required or created. The HF-01 migration
`20261208120000_hf01_class_soft_delete` was preserved and applied to the isolated HF-02
databases. No production migration was executed.

## 12. Git commit

This document and the HF-02 implementation are committed together on
`hotfix/consolidated-class-academic-catalog` and pushed to origin. The branch is not merged
into the production release branch and no release tag was created.

## 13. GitHub CI result

Recorded after push in the completion report. Quality CI on the hotfix branch is the
applicable gate; production deployment is out of scope.

## 14. Remaining requirements for HF-03

- Centralized Academic Year and Academic Term dropdown management.
- Undergraduate terms: 1st Semester, 2nd Semester, optional Summer/Midyear.
- Graduate terms: 1st Trimester, 2nd Trimester, 3rd Trimester.
- Explicit handling/mapping of legacy term strings; no guessing and no bulk rewrite.
- Reuse `src/modules/classes/academic-year.ts` for academic year parsing/normalization.

## 15. Production safety

No production deployment, production database modification, production migration, release
tag, staging change, ADCMS change, course association change, authorization expansion,
credential modification, or signing-key change was performed.

## Requirement mapping

- FR-004 (class management): Create/Edit Class academic year validation corrected; archive
  and deletion behavior preserved.
- FR-020 (audit): class create/edit audit behavior unchanged.
- FR-021 (search/filter): archived filtering behavior unchanged.
- FR-028 (authorization): server-side validation and ownership boundaries preserved.
