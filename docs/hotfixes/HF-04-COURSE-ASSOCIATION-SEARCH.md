# HF-04 — Badge Proposal Course Association and Search

**Status:** HF-04 COMPLETE — LOCAL VALIDATION PASSED — NOT DEPLOYED
**Branch:** `hotfix/consolidated-class-academic-catalog`
**Baseline:** v1.1.14 production code `bd0af0e`
**Prior hotfixes:** HF-01 `c2b2224`, HF-02 `91e15ed`, HF-03 `c8b0fd6`
**Date:** 2026-12-08
**Production:** https://socbadging.hausoc.org — **not modified**

## 1. Confirmed root cause

The Associated Course selector in **Propose a Badge** is populated from the
centralized `courses` table. Faculty-created classes were stored with only free-text
`course_code` / `title` values and a nullable `course_id`, so a class such as
`6ETHACKING · ETHICAL HACKING SEM 1ST 2026` could exist in My Classes while no
centralized Course record existed for it. The selector therefore only showed the
centralized courses that happened to exist (for example `2292 · 6ADET` and
`6IOTSEC · IoT Security`). The selector was also a plain `<select>`, so it was not
searchable.

Root cause: **a missing centralized Course record and a missing Class-to-Course
association created by the legacy class-creation path**, not an authorization
restriction. Reproduced with synthetic fixtures in an isolated database; see
`docs/evidence/hotfixes/HF-04/root-cause-before.txt` and `root-cause-after.txt`.

## 2. Implemented correction

- Added a reusable accessible searchable combobox
  (`src/components/ui/searchable-combobox.tsx`) and a course wrapper
  (`src/components/courses/course-combobox.tsx`).
- Replaced the Associated Course `<select>` in Propose a Badge, Edit Badge Proposal,
  Create Class, Edit Class and Class Settings mapping with the searchable course
  combobox.
- Create Class now links the class to the selected authoritative Course ID and stores
  the Course code from the catalog. Edit Class can map an existing legacy class or
  explicitly unmap it.
- Added `listEligibleCourseOptions` and `isCourseEligibleForActor`:
  - Administrators see the active catalog.
  - Faculty see only courses linked to their non-deleted classes (active or archived),
    plus an explicitly included current course when editing an existing definition.
  - Soft-deleted classes no longer contribute eligibility, but a course stays eligible
    while any other owned non-deleted class references it.
- `createBadgeDefinition` now validates the selected Course ID server-side and rejects
  invalid, archived or out-of-scope courses with `AuthorizationError`.
- Added an admin-only legacy mapping report/apply service
  (`src/modules/catalog/services/course-mapping-service.ts`) and the read-only/opt-in
  script `scripts/hf04-course-mapping-report.ts`.
- Preserved class titles when mapping; only the authoritative `course_id` and
  `course_code` are set. No credential, issuance or signing record is touched.

## 3. Class creation, edit and missing-course behavior

- The Create Class form presents the searchable catalog course selector first.
- When at least one active catalog course exists, selecting a course is required; the
  server rejects a missing or archived association for new classes.
- The Course Code field is kept for legacy imports and is automatically synchronised
  with the selected catalog course.
- If the requested course does not exist in the catalog, the form displays an
  actionable message instructing the Faculty member to ask an Administrator to add it
  in the Course Catalog. No unauthorized Course record is created and no orphaned
  class is silently created through the corrected workflow.
- Edit Class preserves the existing academic period selectors from HF-03 and can map
  an existing legacy class to a catalog course without changing its class ID,
  ownership, section, period or title.
- Multiple sections and academic periods reference the same centralized Course; no
  duplicate Course is created for a different year, semester or trimester.

## 4. Legacy Class-to-Course mapping

An isolated synthetic inventory (8 classes, 6 courses) was used to exercise the
mapping service. Only unique normalized course-code matches were applied
automatically. The full machine-readable before/after reports are stored in
`docs/evidence/hotfixes/HF-04/class-to-course-mapping-{before,apply,after}.json`.

| Class          | Original code | Original class title         | Existing association         | Proposed association               | Confidence | Status             | After apply                                 |
| -------------- | ------------- | ---------------------------- | ---------------------------- | ---------------------------------- | ---------- | ------------------ | ------------------------------------------- |
| `cls-adet`     | 2292          | 6ADET                        | —                            | 2292 — 6ADET                       | HIGH       | UNIQUE_CODE_MATCH  | ALREADY_MAPPED                              |
| `cls-eth`      | 6ETHACKING    | ETHICAL HACKING SEM 1ST 2026 | —                            | 6ETHACKING — Ethical Hacking       | HIGH       | UNIQUE_CODE_MATCH  | ALREADY_MAPPED                              |
| `cls-mapped`   | 6ETHACKING    | Already Mapped Section       | 6ETHACKING — Ethical Hacking | 6ETHACKING — Ethical Hacking       | HIGH       | ALREADY_MAPPED     | ALREADY_MAPPED                              |
| `cls-deleted`  | 6IOTSEC       | Deleted Legacy Class         | —                            | 6IOTSEC — IoT Security             | HIGH       | UNIQUE_CODE_MATCH  | UNIQUE_CODE_MATCH (deleted class preserved) |
| `cls-iot`      | 6IOTSEC       | IOT SECURITY                 | —                            | 6IOTSEC — IoT Security             | HIGH       | UNIQUE_CODE_MATCH  | ALREADY_MAPPED                              |
| `cls-title`    | LEGACY-TITLE  | Unique Title Course          | —                            | UNIQUE-TITLE — Unique Title Course | MEDIUM     | UNIQUE_TITLE_MATCH | UNIQUE_TITLE_MATCH (review required)        |
| `cls-unmapped` | NOPE-999      | No Match At All              | —                            | —                                  | NONE       | UNMAPPED           | UNMAPPED (review required)                  |
| `cls-amb`      | UNKNOWN-AMB   | Shared Ambiguous Title       | —                            | —                                  | NONE       | AMBIGUOUS          | AMBIGUOUS (preserved)                       |

Unresolved mappings are intentionally preserved: the title-only match is MEDIUM
confidence and is not applied automatically; the ambiguous and unmapped classes keep
their original text and null `course_id` for authorized review. No Course record was
merged or deleted and no historical class was deleted.

## 5. Searchable selector

- Search by course code, course title, partial keyword and case-insensitive input.
- Clear `CODE — Title` display using authoritative centralized labels.
- Scrollable list, no-results message, duplicate-option prevention.
- Keyboard navigation (ArrowUp/Down, Home/End, Enter, Escape, Tab) with
  `aria-activedescendant`, `aria-expanded`, `role="listbox"`/`role="option"`.
- Visible selected course, selection persistence while other fields change, and a
  locked course when creating a new version of an existing badge.
- Mobile-safe in-flow results list with wrapped long titles; no horizontal clipping.
- The badge library course filter uses the same eligible course scope.

## 6. Authorization and scope validation

- Faculty only receive courses linked to their own non-deleted classes (active or
  archived); the non-owner fixture sees no proposal panel and no course options.
- Submitting an unauthorized, archived or non-existent Course ID is rejected
  server-side (`AuthorizationError` / validation error), independent of the UI.
- Administrators retain the full active catalog and existing approval boundaries.
- Badge approval/rejection permissions, self-approval restrictions and delegation
  scopes are unchanged.

## 7. Centralized Badge Library integrity

The badge proposal continues to store the centralized `course_id`. Multiple faculty
and multiple class sections reuse the same `BadgeDefinition` / version records. No
draft, pending, approved, rejected, archived or version record was duplicated or
deleted by this change. Archiving or deleting a class does not delete its Course,
badge definitions, proposals, assignments or issued credentials.

## 8. Historical data and credential integrity

The change is additive at the application layer and introduces **no new database
migration**. It updates only `classes.course_id` / `classes.course_code` when an
authorized mapping is applied; class IDs, student/faculty IDs, enrollment IDs,
badge definition/version IDs, proposal IDs, issuance IDs, verification URLs, signed
credential payloads, signatures and signing keys are untouched.

Before/after signed-credential fingerprint check on the isolated E2E database
(18 issuances):

```
before: 18  2cef3172c9af12ae7eb1eb7bd4a068281663536c450fd3ef98588565c70cd57e
after:  18  2cef3172c9af12ae7eb1eb7bd4a068281663536c450fd3ef98588565c70cd57e
```

Evidence: `docs/evidence/hotfixes/HF-04/credential-fingerprint-{before,after}.txt`.

## 9. Database migration decision

No new migration was required. The schema already had the nullable `classes.course_id`
foreign key and centralized `courses` table. The pending HF-01
(`20261208120000_hf01_class_soft_delete`) and HF-03
(`20261208130000_hf03_academic_catalog`) migrations were preserved and applied only
to isolated local databases. The legacy mapping is an opt-in admin script, not an
automatic migration; it never runs on application startup.

## 10. Targeted validation counts

- Full unit suite: **155 files / 1111 tests passed**.
- Targeted HF-04 unit subset: **7 files / 42 tests passed** (combobox search,
  keyboard, no-results, duplicate prevention, eligibility scope, mapping confidence,
  class authorization).
- Targeted integration (isolated MariaDB): **6 tests passed** for course association,
  defect reproduction, multi-section/multi-period reuse, archive/delete eligibility,
  proposal authorization and legacy mapping.
- Prior-hotfix integration regression: **5 files / 43 tests passed** (HF-01 class
  lifecycle, HF-02 academic year, HF-03 academic catalog, badge lifecycle, shared
  badge issuance).
- Playwright HF-04: **5 desktop + 5 mobile = 10 passed**.
- Playwright HF-01/HF-02/HF-03 regression: **8 passed** (desktop + mobile).
- Playwright dialog layout regression (`v1.1.11-dialog-layout`, desktop): **9 passed**.
- `npm run format`, `npm run lint`, `npm run typecheck`, `npm run build`: passed.

## 11. Desktop and mobile results

The HF-04 flow (Administrator catalog creation → Faculty class association → search
by code/title/partial keyword → no-results state → proposal creation → submission)
passed at Desktop Chrome and iPhone 13 viewports. The Edit Class dialog remained
within the viewport and the combobox results wrapped/scrollable without horizontal
overflow. Screenshots are stored in `docs/evidence/hotfixes/HF-04/`.

## 12. Git commit and CI

Implementation commit: `23e4383`.
Documentation commit: `0ec61ce`.
Branch pushed to `origin/hotfix/consolidated-class-academic-catalog`; not merged,
tagged or deployed. GitHub Quality CI: **success** (run `48057475669`,
2026-12-08).

## 13. Advisories carried forward

- ADV-01: Ten unresolved academic period records remain preserved (unchanged).
- ADV-02: The pre-existing enrollment-notification integration failure remains
  unrelated and was not introduced by HF-04.
- ADV-03: No current academic period is configured automatically.
- ADV-04: Full monitoring/reporting integration still requires consolidated
  verification.
- ADV-05: Signed-credential fingerprint evidence for the final migration rehearsal is
  still required during consolidated integration testing.

## 14. Production safety

No production deployment, production database access/modification, production
migration, release tag, production branch merge, staging/ADCMS change, credential
modification or signing-key change was performed. All rehearsals and tests used
isolated local databases.

## Requirement mapping

- FR-004 (class management): create/edit class now establishes an authoritative Course
  association; archive/restore/delete behavior preserved.
- FR-021 (search/filter): searchable Associated Course combobox and legacy mapping
  report.
- FR-024 (Course Catalog): centralized Course identity reused across classes and
  periods; no duplicate Courses.
- FR-025/FR-026 (Badge Library and approval): proposal saves the centralized Course
  ID; approval workflow unchanged.
- FR-027/FR-028 (shared badges and governance): course-scoped proposal eligibility,
  server-side rejection of unauthorized Course IDs, Administrator boundaries
  preserved.
