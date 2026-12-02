# STAGE-8G BADGE ISSUANCE MONITORING REPORT

**Status:** Implemented and tested with advisories.
**Local:** http://127.0.0.1:3000 · **Migrations:** 31
**Evidence:** `docs/evidence/stage-8/8g/monitoring-{desktop,mobile}.png`

## Implemented

- Explicit `RequiredBadgeMapping` by course, optional term, grading period, approved badge and optional deadline. Approved library badges are never automatically mandatory.
- `/monitoring` route with Admin and delegated Faculty access; navigation entry **Badge Issuance Monitoring**.
- Dashboard counts: monitored classes, zero-issuance classes, outstanding, overdue, badge-not-assigned, enrolled/issued coverage.
- Faculty/class report columns: faculty full name, department, course code/title, section, academic year, term, period, required badge, enrolled, issued, not issued, coverage, eligibility (unknown) and status.
- Statuses: Issued, Outstanding, Overdue, Not Yet Due, Badge Not Assigned, No Eligible Students, Exempt.
- Student drill-down from Not Issued/Students actions with student ID, full name, faculty, department, subject/section, badge, period, issuance status and non-issuance reason.
- Student-with-no-badges report mode.
- Approved reason categories (`NOT_ELIGIBLE`, `EXEMPT`, `INCOMPLETE`, `TRANSFER`, `WITHDRAWN`, `OTHER`) with audit.
- CSV and XLSX exports use the same scoped report query and sanitize formula-leading cells.
- Monitoring permission uses the existing RBAC `monitoring.view` with OWN/CLASS/COURSE/DEPARTMENT/SCHOOL scoping.
- Server-side filters/search/pagination; no public-credential monitoring exposure.

## Validation

- Integration: zero/partial coverage, missing assignment, multiple classes, revoked issuance, never-issued students, permission denial.
- E2E desktop/mobile: Admin opens monitoring, cards, export controls; screenshots captured.
- Local 31 migrations; production untouched.

## Advisories / not implemented

- Manual reminder workflow is implemented (8J.4): selection, confirmation preview, grouped faculty email, durable queue/worker, dedupe and audit. Automated reminders remain off.
- Admin dashboard monitoring cards are implemented; reminders remain absent.
- Eligibility is reported as `UNKNOWN`; no institutional eligibility feed is configured.
- Department/course-scoped monitoring is implemented in the service but not exhaustively browser-tested.
- Performance on very large rosters/exports was not benchmarked.
