# STAGE-8 REGRESSION TEST REPORT

## Coverage reconciliation

- Unit count moved from 934 to 932 after removing the obsolete single-student issuance form/action tests (15 tests) and adding direct issuance, route, monitoring, rich-text and course-scope coverage.
- Direct Badge Issuance now has component selection/persistence/summary tests, five-student idempotent integration coverage and desktop/mobile E2E.
- Net reduction reflects removal of superseded UI/action tests, not loss of the issuance workflow.

## Latest results

Unit 932/127 files; integration 184/30 files; E2E rich text 4, student login 4, roles 3, direct issuance 1, monitoring 2; format/lint/typecheck/build pass. No failed tests in the final verified run except environment-specific reruns noted during development.
