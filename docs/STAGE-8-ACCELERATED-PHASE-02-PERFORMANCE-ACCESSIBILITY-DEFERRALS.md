# STAGE 8 ACCELERATED PHASE 2 — PERFORMANCE, ACCESSIBILITY, AND DEFERRALS

**Release target:** v1.1.0  
**Date:** 5 December 2026  
**Status:** EVIDENCE REUSED — LIMITATIONS REQUIRE OWNER ACCEPTANCE

Phase 2 did not repeat the performance or accessibility programs. It reuses the
validated local evidence and records what remains unproven so the owner can
decide whether the limitation is acceptable for the intended deployment.

## 1. Performance

Source: `docs/STAGE-8J6-PERFORMANCE-REPORT.md`  
Evidence: `docs/evidence/stage-8j/performance/benchmark.json`

Validated local workload:

- 1,050 students;
- 1,023 active enrollments;
- 38 issuances;
- 25 concurrent authenticated dashboard fetches.

Observed medians:

| Workload                         | Result |
| -------------------------------- | ------ |
| Dashboard                        | 55 ms  |
| Classes                          | 20 ms  |
| Badge Library                    | 49 ms  |
| Issued Badges                    | 17 ms  |
| Monitoring                       | 62 ms  |
| Backup & Restore                 | 32 ms  |
| Students                         | 17 ms  |
| 25 concurrent dashboard requests | 490 ms |
| Encrypted backup                 | 995 ms |
| Backup verification              | 127 ms |
| Isolated restore drill           | PASS   |

Not executed:

- 5,000 and 10,000 student tiers;
- sustained 50–100 concurrent users;
- CPU/memory percentile profiling;
- production query-plan/N+1 analysis;
- production capacity or SLA claims.

**Decision:** Reuse is valid for local release validation. The owner must either
accept the local-only evidence for a limited deployment or require a capacity
test before production. Do not claim production capacity from these numbers.

## 2. Accessibility

Source: `docs/STAGE-8J5-ACCESSIBILITY-ASSESSMENT.md`  
Evidence: `docs/evidence/stage-8j/accessibility/axe-results.json`

Validated:

- 43 routes scanned at 1440×900 with WCAG 2.0/2.1/2.2 A/AA tags;
- initial 68 violation instances reduced to **0**;
- keyboard form entry, dialogs, rich-text toolbar controls, checkboxes, login,
  navigation, focus visibility, and dialog focus trapping exercised.

Not executed:

- full screen-reader pass;
- browser zoom matrix;
- formal WCAG 2.2 AA conformance audit.

**Decision:** Automated axe evidence is green, but it is not a conformance
claim. The owner must accept the manual screen-reader/zoom deferral or require a
formal accessibility pass before production. Do not label the product WCAG
certified.

## 3. Deferral register

| Item                                                  | Phase 2 status          | Release effect                                                                |
| ----------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| Production-only Playwright tests (18 tests / 3 files) | Not executed            | Requires production authorization and environment; not a local defect signal. |
| Production deployment, migration, rollback rehearsal  | Not executed            | Must be completed by the release operator under the backup procedure.         |
| External email delivery                               | Not executed            | Mailpit/local evidence only; provider/DPA approval remains open.              |
| Privacy/DPO approval                                  | Package prepared        | Owner/DPO sign-off required before production.                                |
| Production backup/restore rehearsal                   | Procedure prepared      | Must be executed against production before migration.                         |
| Account/password/data production comparison           | Local isolated evidence | Production comparison remains an operator pre/post check.                     |
| Performance capacity tiers                            | Not executed            | Owner must accept local-only evidence or require capacity testing.            |
| Full screen-reader and zoom accessibility             | Not executed            | Owner must accept deferral or require formal accessibility testing.           |
| Container security exceptions                         | Matrix prepared         | Owner must decide all 17 rows; row 17 needs security confirmation.            |
| Production signing-key custody/dual control           | Procedure referenced    | Institutional approval required before production.                            |

## 4. Classification

The reused evidence is sufficient for Phase 2 local validation. It does not
prove production capacity, formal accessibility conformance, provider delivery,
or production rollback. Those remain owner decisions or production execution
items; they are not silently accepted by this document.
