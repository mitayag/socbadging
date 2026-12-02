# STAGE-8 RISK REGISTER

| ID   | Risk                                              | Likelihood | Impact   | Mitigation                                                                                                                     | Owner                 |
| ---- | ------------------------------------------------- | ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| R-01 | Credential payload/signature regression           | Low        | Critical | Additive schema only; hash comparison gate; never rewrite issuances; block release on any change                               | Engineering           |
| R-02 | Delegated privilege escalation                    | Medium     | Critical | Protected Admin role; deny-by-default resolver; no self-grant; scoped checks; negative tests                                   | Security/Engineering  |
| R-03 | Rich-text stored XSS                              | Medium     | Critical | Server allowlist sanitization; safe renderer; payload tests; CSP retained                                                      | Security              |
| R-04 | First-time notification misclassification         | Medium     | High     | Persistent first-successful-login; conservative ambiguous handling; decision-matrix tests; activation links                    | Engineering/Registrar |
| R-05 | Enrollment notification duplicates/email flood    | Medium     | High     | Transactional outbox; dedupe keys; retries; no auto reminders; Mailpit tests                                                   | Engineering           |
| R-06 | Monitoring exposes student records                | Medium     | High     | Scope-aware queries/exports; restricted reasons; audit; no public exposure; privacy review                                     | DPO/Engineering       |
| R-07 | Migration failure/data loss                       | Low        | Critical | Additive migrations; disposable snapshot rehearsal; FK/index checks; backup/restore test                                       | DBA/Engineering       |
| R-08 | Monitoring/report performance                     | Medium     | Medium   | Distinct/aggregate queries; pagination; indexes; synthetic volume tests; no N+1                                                | Engineering           |
| R-09 | Rich-text editor dependency/maintenance/licensing | Medium     | Medium   | Open-source MIT editor; assess bundle/accessibility; no paid service; document                                                 | Architecture          |
| R-10 | UI regressions/overflow from layout changes       | Medium     | Medium   | Shared components/tokens; all-route Playwright screenshots; overlap/overflow checks                                            | UI/QA                 |
| R-11 | Hidden-selection issuance (unintended recipients) | Medium     | High     | Visible complete selection review; explicit confirmation; server revalidation; idempotency                                     | Engineering           |
| R-12 | Deadline/compliance assumptions misused           | Medium     | High     | Configurable deadlines; eligibility-aware metrics; "unknown" when unavailable; no misconduct inference only from zero issuance | Owner/HR              |
| R-13 | Scope too large for single release window         | High       | Medium   | Work packages with gates; stop/report when incomplete; no silent omissions                                                     | Owner/Architecture    |
| R-14 | Test/demo data privacy leak                       | Low        | High     | Synthetic data only; no real records; credentials ignored; screenshot review                                                   | QA/Security           |
| R-15 | Permission revocation latency                     | Medium     | Medium   | Resolve per request/session; sensitive actions re-check; document latency                                                      | Engineering           |

## Owner decisions required before release

1. Approve rich-text editor dependency (open-source) and content policy.
2. Approve delegated role templates and department-scope semantics.
3. Approve temporary-credential delivery method (activation link preferred).
4. Approve non-issuance reason categories, retention and DPO review.
5. Approve required-badge mappings and deadline configuration process.
6. Confirm monitoring metrics are not used as sole misconduct evidence.
