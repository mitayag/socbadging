# HF-03 — Centralized Academic Year and Academic Term Management

**Status:** HF-03 COMPLETE — LOCAL VALIDATION PASSED — NOT DEPLOYED
**Branch:** `hotfix/consolidated-class-academic-catalog`
**Baseline:** v1.1.14 production code `bd0af0e`
**Prior hotfixes:** HF-01 `c2b2224`, HF-02 `91e15ed`
**Date:** 2026-12-08
**Production:** https://socbadging.hausoc.org — **not modified**

## 1. Data model and migration

Additive migration `20261208130000_hf03_academic_catalog` introduces:

- `AcademicYear` — consecutive start/end years, canonical unique label, availability.
- `AcademicCalendar` — unique code/name, availability, single `currentPeriodId`.
- `AcademicTerm` — calendar association, unique name and sequence within calendar, availability.
- `AcademicPeriod` — unique academic year + term, OPEN/CLOSED status, class association.
- `classes.academic_period_id` — nullable FK for compatibility; existing
  `academic_year`/`term` text retained for safe historical display.

Invalid year/calendar/term combinations are prevented by construction because a period
references a term, and a term belongs to exactly one calendar. One current period per calendar
is enforced by a single unique `current_period_id` column plus transactional row locking when
the designation changes.

The migration seeds the SEMESTRAL and TRIMESTRAL definitions and the observed `2026-2027`
year, creates every year/term period, and backfills only unambiguous legacy labels. It never
sets a current period, never rewrites class identifiers or historical text, and never touches
credentials or signing keys.

## 2. Administrator management

- **Academic Years** (`/academic-years`): searchable, sortable, paginated list; add year from
  a starting year with automatic ending-year preview; availability management; edit eligible
  unused years; period usage details; safe deletion.
- **Academic Year details** (`/academic-years/[id]`): associated periods, per-calendar current
  designation, status open/close, missing-period creation, and guarded deletion.
- **Academic Terms & Calendars** (`/academic-terms`): calendar availability, seed
  initialization, add/edit terms and sequences, optional Summer/Midyear availability, and
  current-period inspection.
- Navigation entries sit next to Course Catalog. All routes and mutations require the
  Administrator role; Faculty do not receive management privileges.

## 3. Create and Edit Class

Manual academic year/term inputs were replaced by centralized selectors:

1. Academic Calendar.
2. Academic Year.
3. Academic Term filtered to the selected calendar.

The server resolves the authoritative `AcademicPeriod` and stores its reference plus the
canonical year/term text. Incompatible calendar-term combinations, unavailable/closed periods,
and missing selections are rejected server-side.

- Create requires an explicit valid period.
- Edit preserves the existing period unless changed.
- Historical/closed assigned periods remain readable and can be saved during unrelated edits.
- Legacy unresolved classes display their original text and offer an explicit
  “Keep the existing legacy academic period” option. They are not silently reassigned.
- No current period is used as an automatic replacement during edits.
- Course association is preserved; calendar is selected explicitly because the existing
  Course model does not reliably identify the academic calendar.

## 4. Independent current periods

Current periods are configured independently per calendar through `AcademicCalendar.currentPeriodId`.
Setting a new current period locks the calendar row, updates the single pointer atomically,
and records an audit event with the previous designation. Clearing is explicit. Changing the
current period never archives or deletes classes.

## 5. Legacy inventory and compatibility

Local read-only inventory: 37 classes, all canonical `2026-2027`.

- `First Semester` (26) and `1ST SEMESTER` (1) map to SEMESTRAL / 1st Semester.
- `First` (8), `Automated` (1) and `Controlled Acceptance` (1) remain unresolved with original
  text preserved.
- No ambiguous value was guessed and no class was deleted or bulk-rewritten.

Full matrix and correction guidance:
`docs/evidence/hotfixes/HF-03/legacy-mapping-matrix.md`.

## 6. Historical credential integrity

No issued credential payload, identifier, verification URL, signature or signing key was
modified. The migration only adds catalog tables and one nullable class reference, and may set
that reference from an unambiguous legacy label.

## 7. Targeted validation counts

- Full unit suite: **152 files / 1090 tests passed**.
- Targeted unit subset: **7 files / 76 tests passed**.
- Targeted integration: **5 files / 43 tests passed** on isolated MariaDB.
- Playwright HF-01 + HF-02 + HF-03: **8 passed** (desktop + mobile).
- Playwright dialog layout regression: **9 passed** (desktop).
- `npm run format`, `npm run lint`, `npm run typecheck`, `npm run build`: passed.

The pre-existing `enrollment-notification` integration failure was reproduced on the HF-02
baseline and is unrelated to HF-03.

## 8. HF-01/HF-02 regression

Active-only My Classes, archived navigation, archive/restore/delete, deletion eligibility,
soft-delete exclusion, authorization boundaries and dialog layout remain intact. The HF-02
academic-year parser is reused for legacy canonicalization and is still covered by its tests.

## 9. Database migration decision

One additive migration was required for the new catalog entities and the nullable class
reference. The HF-01 migration is preserved. Migrations were applied only to isolated local
databases; no production migration was executed. No migration fails on an unusual legacy term
label because ambiguous records are preserved without an association.

## 10. Git commit

Committed on `hotfix/consolidated-class-academic-catalog` and pushed to origin after local
validation. The branch is not merged into the production release branch and no release tag was
created. See the completion report for the commit hash and CI run.

## 11. Assumptions and follow-up

- `2026-2027` is bootstrapped because it is the only observed local institutional year; this
  does not designate a current period.
- Summer/Midyear is seeded unavailable and remains configurable.
- Administrators add later years explicitly; every new year receives periods for all current
  term definitions, and every new term receives periods for all existing years.
- Unresolved legacy classes can be corrected by the owning Faculty member through the explicit
  period selector, or reviewed by an Administrator. No automatic guess is performed.

## Requirement mapping

- FR-004 (class management): centralized period selection for create/edit; historical display.
- FR-020 (audit): year/calendar/term/period/current-period mutations audited.
- FR-021 (search/filter): academic year list search/sort/pagination.
- FR-024/FR-025 independence: catalog records and class references are additive; no destructive
  coupling.
- FR-028 (authorization): Administrator-only catalog management; Faculty owner rules preserved.
