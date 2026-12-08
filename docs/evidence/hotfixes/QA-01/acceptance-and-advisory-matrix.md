# QA-01 Acceptance and Advisory Matrix

## Hotfix acceptance

| Hotfix                              | Result | Primary evidence                                                             |
| ----------------------------------- | ------ | ---------------------------------------------------------------------------- |
| HF-01 Class lifecycle               | PASS   | HF-01 E2E (desktop/mobile), lifecycle integration, issuance-blocked deletion |
| HF-02 Academic year validation      | PASS   | HF-02 E2E, parser unit tests, shared validation                              |
| HF-03 Academic period management    | PASS   | HF-03 E2E, catalog integration, migration rehearsal                          |
| HF-04 Course association and search | PASS   | HF-04 E2E, combobox/eligibility tests, proposal authorization                |

## Advisory resolution

| Advisory | Finding                                                                      | Action                                                                                  | Status                     | Remaining impact                          |
| -------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------- |
| ADV-01   | 11 unresolved legacy periods (First 9, Automated 1, Controlled Acceptance 1) | Preserved original values; no guessing; admin correction documented                     | ACCEPTABLE ADVISORY        | Admin review required                     |
| ADV-02   | Notification test assertions used stale email copy                           | Corrected assertions; verified Mailpit delivery and all enrollment states               | RESOLVED                   | None                                      |
| ADV-03   | No current period configured by migration                                    | Verified independent admin designation; guide prepared                                  | ACCEPTABLE ADVISORY        | Admin configuration required              |
| ADV-04   | Monitoring/reporting integration                                             | Dashboard/monitoring integration + Stage 8 monitoring E2E pass                          | PASS                       | None                                      |
| ADV-05   | Historical credential integrity                                              | Before/after fingerprints identical through migration and mapping                       | PASS                       | None                                      |
| ADV-06   | Production Course mapping                                                    | Dry run, unique-code apply, idempotency, deleted/ambiguous preservation, audit verified | PASS                       | Admin-controlled procedure                |
| ADV-07   | Legacy free-text class creation bypass                                       | New classes require an active centralized Course; no Faculty bypass remains             | RESOLVED (release blocker) | Faculty must select/create catalog Course |
| ADV-08   | Faculty Course unmapping                                                     | Mapped classes locked for Faculty; Admin correction only when no assignments/issuances  | RESOLVED (release blocker) | Admin-controlled correction               |

## Release blockers check

| Gate                                      | Result                                                           |
| ----------------------------------------- | ---------------------------------------------------------------- |
| Data loss                                 | None                                                             |
| Historical credential corruption          | None                                                             |
| Authentication failure                    | None (auth/admin E2E pass)                                       |
| Authorization bypass                      | ADV-07/08 fixed; no known bypass remains                         |
| New orphaned class creation               | Prevented server-side                                            |
| Unsafe Course unmapping                   | Prevented server-side                                            |
| Incorrect academic period associations    | None introduced; ambiguous values preserved                      |
| Actual enrollment notification regression | None; test-only copy mismatch fixed                              |
| Migration failure                         | None; 40 → 42 migrations applied cleanly                         |
| Failed mandatory tests                    | None (2 backup operational files skipped by harness requirement) |
| Failed production-compatible build        | None; AMD64 web/tools/worker/signer built                        |
| New release-blocking security finding     | None; pre-existing baseline findings unchanged                   |
| Missing backup/rollback procedure         | None; documented in the v1.2.0 deployment plan                   |
