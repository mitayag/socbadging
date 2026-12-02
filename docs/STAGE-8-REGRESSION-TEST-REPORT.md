# STAGE-8 REGRESSION TEST REPORT

## Coverage reconciliation

- Unit count moved from 934 to 932 after removing the obsolete single-student issuance form/action tests (15 tests) and adding direct issuance, route, monitoring, rich-text and course-scope coverage.
- Direct Badge Issuance now has component selection/persistence/summary tests, five-student idempotent integration coverage and desktop/mobile E2E.
- Net reduction reflects removal of superseded UI/action tests, not loss of the issuance workflow.

## Latest results

8J.3 final: unit 932/127; integration 184/30; E2E monitoring/rich text/student login/direct issuance/roles **18 passed** (desktop+mobile); npm ci, format, lint, typecheck, build and local health pass. No failed tests in the final verified run.
