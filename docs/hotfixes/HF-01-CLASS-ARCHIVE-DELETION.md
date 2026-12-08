# HF-01 — Class Deletion and Archive Management

**Status:** HF-01 COMPLETE — LOCAL VALIDATION PASSED — NOT DEPLOYED
**Branch:** `hotfix/consolidated-class-academic-catalog`
**Baseline:** v1.1.14 production code `bd0af0e` (docs record `9caba6b`)
**Date:** 2026-12-08
**HEAD at implementation start:** `9caba6bcf644f188d251d63aeb81a901b83771c4`
**Production:** https://socbadging.hausoc.org — **not modified**

## 1. Root cause

`listClasses` accepted an optional status filter and the My Classes page defaulted to
"All Statuses", so ACTIVE and ARCHIVED classes were rendered together in one table. There was
no archival-specific navigation surface and no deletion path. The class lifecycle only
supported ACTIVE/ARCHIVED toggling, with no server-side concept of a deleted class and no
issuance-history eligibility check for removal.

## 2. Implementation summary

- Added an additive `classes.deleted_at` column (migration
  `20261208120000_hf01_class_soft_delete`) plus a supporting owner/status/deleted index.
- `listClasses` is now hard-scoped to `status = ACTIVE AND deleted_at IS NULL` for every
  query, count, sort, pagination and selector. The obsolete status filter was removed from
  the normal listing.
- Added `listArchivedClasses` with owner scope, search, academic year/term filters, sorting
  (including issued-badge count) and pagination.
- Added `deleteClass` (soft delete) and `restoreClass`; `setClassStatus` remains the archive
  path and now refuses deleted records.
- Added Archived Classes navigation, page, row actions and reusable confirmation dialogs.
- Excluded deleted/archived classes from active operational counts and selectors
  (dashboard, monitoring, delegation, course catalog, class options).
- Archived classes are read-only for badges/issuance in the class workspace; historical
  roster, badges and issued credentials remain viewable.

## 3. Class lifecycle and deletion eligibility rules

States: `ACTIVE`, `ARCHIVED`, and soft-deleted (`deleted_at` set, status stored as `ARCHIVED`).

A class may be deleted only when **all** of the following hold, rechecked inside the
deletion transaction while holding `SELECT ... FOR UPDATE` on the class row:

- The class has **zero** `badge_issuances` rows for any status — ACTIVE, REVOKED, EXPIRED
  or otherwise retained.
- There are no `READY`/`SIGNING` issuance batches for the class.
- There are no unexpired `issuance_tuple_reservations` for the class.

If any issuance history exists, deletion is rejected and the operator is told to archive
instead. If issuance is in progress, deletion is also rejected. Deletion never hard-deletes
students, student accounts, faculty, courses, badge definitions/templates, enrollments,
credentials, audit records or signing keys.

Archived classes can be restored to ACTIVE. Deleted classes cannot be archived/restored or
listed; they are retained only for auditability.

## 4. Archived Classes navigation and screenshots

- Sidebar entry **Archived Classes** (`/classes/archived`) is shown to Administrators and
  Faculty next to Classes. Faculty see only their own archived classes; Administrators see
  all (read-only).
- The page provides search, academic-year/term filters, sorting, pagination, course/section,
  term/academic year, faculty owner, historical issuance count, roster/badges/credentials
  links, Restore, and Delete only where issuance history is zero.
- My Classes also links to Archived Classes in the page heading.

Sanitized screenshots (desktop and mobile) are stored in
`docs/evidence/hotfixes/HF-01/`:

- `archived-empty-{desktop,mobile}.png`
- `archive-dialog-{desktop,mobile}.png`
- `archived-list-{desktop,mobile}.png`
- `delete-dialog-{desktop,mobile}.png`
- `active-list-{desktop,mobile}.png`

## 5. Database migration decision

A single additive migration was required to distinguish "archived" from "deleted" while
preserving history. `deleted_at DATETIME(3) NULL` plus
`classes(owner_user_id, status, deleted_at)` were added. No data was removed or rewritten and
no destructive cascade was introduced. The migration was rehearsed against isolated local
databases (`badging_hf01_test`, `badging_hf01_e2e`); the production database was never
touched.

## 6. Authorization and concurrency results

- Delete/archive/restore enforce class ownership server-side (`requireClassOwner`), matching
  the existing administrator-read-only and faculty-owner boundaries.
- Cross-owner faculty, other faculty, and Administrator mutation attempts are rejected
  (unit + integration tests).
- Deletion acquires a row lock (`SELECT ... FOR UPDATE`) before counting issuance history.
  Signed issuance and batch commit already lock the class row (`FOR UPDATE` /
  `LOCK IN SHARE MODE`), so deletion and issuance serialize. An integration test holds an
  uncommitted issuance under the class lock, starts deletion, then releases: deletion blocks
  and rejects instead of bypassing eligibility.
- Successful archive, restore and delete write audit records (`class.archived`,
  `class.reopened`, `class.deleted`).

## 7. Targeted validation counts

- Unit suite (`npm test`): **148 files / 1033 tests passed**.
- Class lifecycle unit tests: 10 passed.
- Class lifecycle integration tests (real MariaDB, isolated DB): **8 passed** including
  concurrent issuance and record preservation.
- Related integration regression (dashboard, monitoring, signed issuance, batch commit):
  **31 passed**.
- Playwright HF-01 spec (`desktop` + `mobile`): **2 passed** across the full
  archive → restore → delete → blocked-delete flow.
- `npm run format`: passed.
- `npm run lint`: passed.
- `npm run typecheck` (`tsc --noEmit`): passed.
- `npm run build` (production): passed.

## 8. Git commit

Implementation commit: `c2b2224` — `feat(hf-01): separate archived classes and add safe class deletion`.
Branch pushed to `origin/hotfix/consolidated-class-academic-catalog`; not merged, tagged or
deployed.

## 9. Remaining issues / assumptions

- Administrator class mutation remains read-only, preserving the pre-existing UI/authorization
  boundary. Administrators can inspect archived classes but only the owning Faculty member
  can archive, restore or delete.
- Deleting a class with a still-valid pending issuance reservation is rejected until the
  reservation expires or the operation completes; this is the safe reversible choice.
- Full HF-04 course association/searchable selectors are intentionally out of scope.
- Existing integration/E2E suites that mutate shared fixture classes were not run in full;
  targeted affected suites were run.

## 10. Production safety

No production deployment, release tag, production database migration, or production data
change was performed. All migration rehearsals and tests used isolated local databases.

## Requirement mapping

- FR-004 (class management/archive): archive/restore preserved, deletion added.
- FR-020 (audit): archive/restore/delete audit events.
- FR-021 (search/filter): archived search/filter/sort/pagination.
- FR-024/FR-025 independence: deleting/archiving a class never deletes centralized courses or
  badge definitions.
- FR-028 (authorization): ownership-scoped mutations, unauthorized attempts rejected.
