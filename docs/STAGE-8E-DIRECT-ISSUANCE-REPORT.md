# STAGE-8E DIRECT BADGE ISSUANCE REPORT

**Work package:** 8E — Searchable Multi-Student Direct Badge Issuance
**Requirements:** FR-S8-001.1–001.9
**Date:** 2 December 2026
**Status:** Implemented and tested with documented advisories.
**Local application:** http://127.0.0.1:3000 (healthy, 26 migrations)

## 1. Implementation

- Renamed the class issuance section to **Direct Badge Issuance**; the single-student selector is replaced in the page by a multi-student workflow.
- Faculty select one active badge template, then search the class roster by student ID or full name (case-insensitive). Rows show Select, Student ID, Student Name, Enrollment Status and Badge Status.
- Checkboxes support page selection and filtered select-all with explicit counts, a persistent selected counter, hidden-selection counting across pages/filters, duplicate selection prevention and clear selection.
- Selection is reset only when the badge changes; it persists across paging and search.
- Server action accepts only same-class, faculty-owned active badges and active enrollments. Removed/unknown students are skipped; revoked/expired/duplicate states are reported by the issuance service.
- Each student is issued through the existing signing, status-list, outbox, audit and idempotency path. Repeating the operation returns duplicates without creating new credentials.
- Result summary reports issued, already issued, skipped and failed counts with per-student reasons. Email/outbox failure does not roll back issuance.
- Existing CSV/XLSX batch issuance remains available below the direct workflow.
- Direct-operation summary audit: `badge.direct_issuance_completed`; individual issuance retains `badge.issued`.

## 2. Database

No migration. Uses existing classes, enrollments, badge templates, issuances, notification outbox and audit tables. Local migrations remain 26; production untouched.

## 3. Tests (actual)

| Gate                                      | Result                     |
| ----------------------------------------- | -------------------------- |
| Format / lint / typecheck                 | PASS                       |
| Unit                                      | **932 passed / 127 files** |
| Integration (MariaDB)                     | **184 passed / 30 files**  |
| E2E direct issuance UI (desktop + mobile) | **2 passed**               |
| Production build                          | PASS                       |

Coverage includes selection persistence across pages/filters, filtered select-all, submitted student IDs, summary display, five-student direct issuance in one operation, idempotent duplicate retry, removed-student skipping and same-class/ownership enforcement.

## 4. Acceptance

| Requirement                                                    | Result                        |
| -------------------------------------------------------------- | ----------------------------- |
| FR-S8-001.1 rename to Direct Badge Issuance                    | PASS                          |
| FR-S8-001.2 badge selector + searchable student table          | PASS                          |
| FR-S8-001.3 checkboxes/page/filtered select-all/counter/review | PASS                          |
| FR-S8-001.4 required columns                                   | PASS                          |
| FR-S8-001.5 persistent/hidden selection                        | PASS                          |
| FR-S8-001.6 server-side eligibility                            | PASS                          |
| FR-S8-001.7 reuse signing/outbox/audit; CSV retained           | PASS                          |
| FR-S8-001.8 result summary/reasons                             | PASS                          |
| FR-S8-001.9 idempotency; email failure isolation               | PASS (existing issuance path) |

Five eligible students can be issued one badge in one confirmed operation without a spreadsheet.

## 5. Screenshots

`docs/evidence/stage-8/8e/direct-issuance-{desktop,mobile}.png`

## 6. Advisories

- The E2E test verifies the renamed workflow, search, selection controls and empty guidance; the five-student path is covered by integration with a test signer.
- The unused legacy single-student form/section/action and their obsolete tests were removed after confirming no active route, API or integration dependency. CSV/XLSX batch issuance remains intact.
- UI pagination is client-side for the class roster; very large rosters should be revisited in the performance gate.
- No production migration, deployment, issuance or email occurred.

## 7. Local app and Git

- Local: http://127.0.0.1:3000, health ready, 26 migrations.
- Branch `feature/stage-8-release-2`; no push/merge/tag; production untouched.
