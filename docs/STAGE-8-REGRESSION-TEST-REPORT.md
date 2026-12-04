# STAGE-8 REGRESSION TEST REPORT

## Coverage reconciliation

- Unit count moved from 934 to 932 after removing the obsolete single-student issuance form/action tests (15 tests) and adding direct issuance, route, monitoring, rich-text and course-scope coverage.
- Direct Badge Issuance now has component selection/persistence/summary tests, five-student idempotent integration coverage and desktop/mobile E2E.
- Net reduction reflects removal of superseded UI/action tests, not loss of the issuance workflow.

## Latest results

8J.3 final: unit 932/127; integration 184/30; E2E monitoring/rich text/student login/direct issuance/roles **18 passed** (desktop+mobile); npm ci, format, lint, typecheck, build and local health pass. No failed tests in the final verified run.

## Task 06 — Playwright closure (5 December 2026)

- Unit 957/132 files; MariaDB integration 268 passed / 13 opt-in skipped / 38 files; production build pass; local `/api/health` HTTP 200.
- Local Playwright: 124 discovered (22 files), 122 passed, 2 justified skips (mobile width matrix and mobile evidence capture), 0 failed, 0 flaky. Desktop 62/62; mobile 60/60 applicable. Duration 16.7 minutes.
- Production-only browser inventory: 18 tests / 3 files, excluded locally and not executed.
- See `docs/STAGE-8-TASK-06-PLAYWRIGHT-CLOSURE.md` and `docs/evidence/stage-8j/task-06/`.
