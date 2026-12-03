# STAGE 8 TECHNICAL PRIVACY IMPACT ASSESSMENT

**Assessment basis:** Republic Act No. 10173 (Data Privacy Act of 2012), its IRR and NPC guidance, translated into technical controls. This is a technical assessment; it is **not** DPO approval or a legal opinion.

## 1. Processing inventory

| Data                                       | Purpose                                        | Storage / recipients                  | Retention                                    |
| ------------------------------------------ | ---------------------------------------------- | ------------------------------------- | -------------------------------------------- |
| Student name, number, email, enrollment    | roster, badge eligibility, credential issuance | DB, notices, exports, backups         | academic lifecycle + institutional retention |
| Student account/login history, activation  | portal access and first-time handling          | DB, audit, backups                    | account lifecycle                            |
| Faculty identity, department, roles/scopes | authorization, delegation, monitoring          | DB, audit, backups                    | employment/account lifecycle                 |
| Faculty login history                      | onboarding decision matrix                     | DB, audit, backups                    | account lifecycle                            |
| Suspension reasons/remarks/history         | accountable access control                     | restricted admin UI/audit, not public | policy-defined, preserved for accountability |
| Monitoring rows and non-issuance reasons   | compliance/reporting                           | scoped admin/delegated UI, exports    | term/report retention                        |
| Issued credential snapshots/signatures     | verification/credentials                       | DB, public verification, backups      | credential/issuance lifecycle                |
| Email notification payloads/events         | delivery/retry/provider status                 | outbox, provider, Mailpit locally     | operational retention                        |
| Backups (DB/media/signing key)             | disaster recovery                              | encrypted local/off-site storage      | schedule/retention; pre-upgrade protected    |
| Audit/security events                      | accountability                                 | DB/backups                            | institutional audit retention                |

## 2. Data flows

1. Enrollment/roster → student identity/enrollment → account activation and notifications.
2. Faculty creation → role/scope assignments → portal access and delegated functions.
3. Class badges/issuance → immutable signed credential snapshots → public verification/download.
4. Monitoring → scoped aggregate and individual reports → CSV/XLSX exports.
5. Suspension/reactivation → session/token revocation → history, audit and status notification.
6. Backup → authenticated AES-256-GCM encrypted archive → local/off-site storage → isolated restoration.

## 3. Access and minimization

- Administrators: school-wide; delegated faculty: explicit permission + scope; students/public: no monitoring or suspension access.
- Monitoring student names/IDs are limited to authorized reports; non-issuance reasons never appear on public credentials.
- Reminder and suspension emails omit student details and confidential administrative reasons.
- Faculty suspension cannot target Admins/self/out-of-scope accounts.
- Backup downloads are Admin-only; archives contain account/credential data and are excluded from Git.

## 4. Technical controls implemented/tested

- RBAC deny-by-default, scoped queries/exports, protected Admin role.
- Hash-only single-use activation tokens (48h), session revocation on suspension.
- Rich-text allowlist sanitation; notification provider authentication.
- Authenticated AES-256-GCM backups, scrypt-derived keys, restricted backup agent.
- Audit logging for sensitive account, role, credential, monitoring and backup actions.
- Local tests: unit 932, integration 191, E2E 18, axe 0/46 routes, migration/credential gate passed.

## 5. Privacy risk register (residual)

| Risk                                        | Likelihood/impact | Residual control                                                                | Decision                      |
| ------------------------------------------- | ----------------- | ------------------------------------------------------------------------------- | ----------------------------- |
| Individual monitoring/export disclosure     | Medium/High       | scoped RBAC + audit; no public exposure                                         | DPO/owner review              |
| Suspension reason sensitivity               | Medium/High       | restricted UI/audit; email omits reason                                         | retention policy approval     |
| Backup contains password hashes/credentials | Medium/High       | GCM encryption, restricted agent/download                                       | off-site/key custody approval |
| Restored jobs re-sending old email          | Low/High          | restored environment not started with live worker; notification state preserved | drill procedure               |
| Provider retention/off-site jurisdiction    | Medium/High       | recipient policy; local Mailpit tests                                           | vendor/DPO decision           |
| Long retention of audit/login history       | Medium/Medium     | documented retention pending approval                                           | institutional policy          |
| Signing-key recovery                        | Low/High          | encrypted key backup, protected files                                           | dual-control approval         |

## 6. Required institutional decisions

- DPO approval of lawful basis, notices, retention schedule, data-subject request procedure and breach response.
- Approved monitoring/export scope and non-issuance reason categories.
- Off-site backup destination, encryption key custody, retention/secure deletion and access approvals.
- Signing-key recovery dual control and custody.
- Production email provider/DPA and recipient policy.
- Legal review of employee/student monitoring notices.

**No claim of DPO approval or unconditional legal compliance is made.**
