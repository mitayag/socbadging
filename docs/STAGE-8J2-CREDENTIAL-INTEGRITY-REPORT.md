# STAGE-8J.2 CREDENTIAL INTEGRITY REPORT

**Result: PASSED**
**Credentials tested:** 3 (ACTIVE, EXPIRED, REVOKED)
**Baseline:** v1.0.0 / `c64038b5caaccb0b378609d33de487e1e82a17d1`

## Results

| Check                                                    | Result                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| Original signed payload hashes recorded                  | PASS                                                         |
| Post-migration canonical signed payload hashes unchanged | PASS (3/3)                                                   |
| Original signatures valid after migration                | PASS (3/3, cryptographically verified with original key)     |
| Signatures valid on restored baseline                    | PASS (3/3)                                                   |
| Credential identifiers unchanged                         | PASS                                                         |
| Public verification pages                                | PASS (200; Active/Expired/Revoked displayed correctly)       |
| JSON downloads                                           | PASS (200; hashes unchanged)                                 |
| PDF endpoints                                            | PASS (200)                                                   |
| Badge artwork                                            | PASS (200; checksums unchanged)                              |
| Historical badge version references                      | PASS (definition/version/assignment relationships preserved) |
| Revocation/expiration state                              | PASS (synthetic states preserved)                            |

No credential was re-signed or rewritten.

## Evidence

- `docs/evidence/stage-8j/credential-integrity/pre-http.json`
- `docs/evidence/stage-8j/credential-integrity/post-http.json`
- `docs/evidence/stage-8j/credential-integrity/comparison.json`
- `docs/evidence/stage-8j/credential-integrity/restored-verification.json`
- `docs/evidence/stage-8j/credential-integrity/pre-media.sha256`
- `docs/evidence/stage-8j/credential-integrity/post-media.sha256`
- `docs/evidence/stage-8j/credential-integrity/post-status-text.txt`

## Notes

The migrated public application reported signer/worker health unavailable during the isolated launch, but public credential page/JSON/download/PDF/image reads and cryptographic signature verification all succeeded using the preserved original key. This does not affect historical payload integrity; production readiness still requires the overall release gates.

## Final 8J.8 update — final 35 schema

Three historical credentials (ACTIVE, EXPIRED, REVOKED) retained identical canonical payload hashes and valid original signatures after the 22→35 migration. Public pages, JSON downloads, PDFs and artwork returned 200; JSON/download/image hashes unchanged; media checksums unchanged; revocation/expiration states preserved. A new synthetic credential issued on the migrated stack verified and its notification reached SENT via isolated Mailpit.

Evidence: `docs/evidence/stage-8j/final-migration/{gate-summary.json,final-http.json,post-credential-check.json,final-media.sha256,final-health.json}`.
