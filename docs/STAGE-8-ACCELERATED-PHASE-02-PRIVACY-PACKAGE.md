# STAGE 8 ACCELERATED PHASE 2 — PRIVACY PACKAGE

**Release target:** v1.1.0  
**Date:** 5 December 2026  
**Basis:** Republic Act No. 10173 (Data Privacy Act of 2012), IRR, and NPC
guidance translated into technical controls  
**Status:** TECHNICAL PACKAGE READY — DPO/OWNER APPROVAL PENDING

This package is not DPO approval, a legal opinion, or a claim of unconditional
compliance. It consolidates the technical privacy evidence for DPO/owner review.

## 1. Processing inventory

| Data                                       | Purpose                               | Storage / recipients                  | Retention                                    |
| ------------------------------------------ | ------------------------------------- | ------------------------------------- | -------------------------------------------- |
| Student name, number, email, enrollment    | roster, eligibility, issuance         | DB, notices, exports, backups         | academic lifecycle + institutional retention |
| Student account/login history, activation  | portal access and first-time handling | DB, audit, backups                    | account lifecycle                            |
| Faculty identity, department, roles/scopes | authorization, delegation, monitoring | DB, audit, backups                    | employment/account lifecycle                 |
| Faculty login history                      | onboarding decision matrix            | DB, audit, backups                    | account lifecycle                            |
| Suspension reasons/remarks/history         | accountable access control            | restricted admin UI/audit, not public | policy-defined, preserved for accountability |
| Monitoring rows and non-issuance reasons   | compliance/reporting                  | scoped admin/delegated UI, exports    | term/report retention                        |
| Issued credential snapshots/signatures     | verification/credentials              | DB, public verification, backups      | credential/issuance lifecycle                |
| Email notification payloads/events         | delivery/retry/provider status        | outbox, provider, Mailpit locally     | operational retention                        |
| Backups (DB/media/signing key)             | disaster recovery                     | encrypted local/off-site storage      | schedule/retention; pre-upgrade protected    |
| Audit/security events                      | accountability                        | DB/backups                            | institutional audit retention                |

## 2. Data flows

1. Enrollment/roster → student identity/enrollment → activation and notices.
2. Faculty creation → role/scope assignment → portal access and delegation.
3. Class badges/issuance → immutable signed snapshots → public verification.
4. Monitoring → scoped aggregate/individual reports → CSV/XLSX exports.
5. Suspension/reactivation → session/token revocation → history, audit, notice.
6. Backup → authenticated AES-256-GCM archive → local/off-site → isolated restore.

## 3. Access and minimization

- Administrators: school-wide; delegated faculty: explicit permission + scope.
- Students/public: no monitoring or suspension access.
- Public credentials show no recipient email by default.
- Non-issuance reasons never appear on public credentials.
- Reminder and suspension emails omit student details and confidential reasons.
- Faculty suspension cannot target Admins, self, or out-of-scope accounts.
- Backup downloads are Admin-only; archives are excluded from Git.

## 4. Technical controls evidenced

- RBAC deny-by-default and scoped queries/exports.
- Hash-only single-use activation tokens (48h) and session revocation.
- Rich-text allowlist sanitation and notification-provider authentication.
- Authenticated AES-256-GCM backups with scrypt-derived keys.
- Audit logging for sensitive account, role, credential, monitoring, backup.
- Public verification status handling for ACTIVE, EXPIRED, and REVOKED.
- Immutable credential snapshots; migration does not rewrite issued records.
- Local tests: 957 unit, 268 integration, 122 applicable E2E, axe 0 violations.
- Phase 2 isolated migration preserved users, password hashes, students, classes,
  enrollments, badges, assignments, issuances, notifications, audits, and media;
  all three credential signatures verified before and after migration.

## 5. Residual privacy risks

| Risk                                        | Likelihood/impact | Residual control                                                                | Required decision             |
| ------------------------------------------- | ----------------- | ------------------------------------------------------------------------------- | ----------------------------- |
| Individual monitoring/export disclosure     | Medium/High       | scoped RBAC + audit; no public exposure                                         | DPO/owner review              |
| Suspension reason sensitivity               | Medium/High       | restricted UI/audit; email omits reason                                         | retention policy approval     |
| Backup contains password hashes/credentials | Medium/High       | GCM encryption, restricted agent/download                                       | off-site/key custody approval |
| Restored jobs re-sending old email          | Low/High          | restored environment not started with live worker; notification state preserved | drill procedure               |
| Provider retention/off-site jurisdiction    | Medium/High       | recipient policy; local Mailpit tests                                           | vendor/DPA decision           |
| Long retention of audit/login history       | Medium/Medium     | documented retention pending approval                                           | institutional policy          |
| Signing-key recovery                        | Low/High          | encrypted key backup, protected files                                           | dual-control approval         |

## 6. Required institutional decisions

- DPO approval of lawful basis, notices, retention schedule, data-subject
  request procedure, and breach response.
- Approved monitoring/export scope and non-issuance reason categories.
- Off-site backup destination, encryption-key custody, retention/secure
  deletion, and access approvals.
- Signing-key recovery dual control and custody.
- Production email provider/DPA and recipient policy.
- Legal review of employee/student monitoring notices.

## 7. Evidence index

- `docs/STAGE-8-PRIVACY-IMPACT-ASSESSMENT.md`
- `docs/STAGE-8-ACCELERATED-PHASE-02-REPORT.md`
- `docs/evidence/stage-8j/accelerated-phase-02/comparison.json`
- `docs/evidence/stage-8j/accelerated-phase-02/pre-migration.json`
- `docs/evidence/stage-8j/accelerated-phase-02/post-migration.json`
- `docs/evidence/stage-8j/accelerated-phase-02/runtime/credential-http-check.json`
- `docs/evidence/stage-8j/task-02/results.json` through `task-05/results.json`

## 8. Statement

No DPO approval, legal certification, or unconditional privacy compliance is
claimed. Production processing should not begin until the required decisions
above are recorded.
