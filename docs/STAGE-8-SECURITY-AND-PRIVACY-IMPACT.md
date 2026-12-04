# STAGE-8 SECURITY AND PRIVACY IMPACT

## 1. Threat model (delta)

| Threat                               | Area                                      | Control                                                                                          |
| ------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Broken access control / IDOR         | Roles, monitoring, exports, badge editing | Deny-by-default permission resolver; scope filters; server-side checks on every route/API/export |
| Privilege escalation                 | Delegation                                | Protected Admin role; no self-grant; admin-only role administration; negative tests              |
| Department scope bypass              | Departments, monitoring                   | Department-scoped queries and explicit scope checks                                              |
| Password-reset abuse                 | Account support                           | Target must be faculty in scope; never Admin; session revocation; audit                          |
| Self-approval                        | Badge approval delegation                 | Approver cannot be the proposal/version creator                                                  |
| Unauthorized badge deletion/revision | 8D                                        | Ownership/permission checks; dependency checks; versioning only                                  |
| Duplicate/race issuance              | 8E                                        | Server-side idempotency/tuple constraints and transactional issuance reuse                       |
| Stored/reflected XSS                 | Rich text                                 | Server allowlist sanitization; safe renderer; CSP-preserving output; no raw untrusted HTML       |
| HTML/CSS/JS URL injection            | Rich text                                 | Allowlist tags/attrs; safe href schemes; no scripts/styles/iframes/objects                       |
| CSRF/session fixation                | Auth                                      | Existing session/CSRF protections retained; server actions; no weakening                         |
| Auth boundary bypass                 | Student portal                            | Server role checks; separate entry points are UX, not authorization                              |
| Temp credential exposure             | Enrollment                                | Activation links preferred; forced change/expiry; no plaintext logs; hashed tokens               |
| Activation replay                    | Enrollment                                | Single-use hashed tokens with expiry (existing student token architecture)                       |
| Account enumeration                  | Recovery/login                            | Generic responses; rate limits retained                                                          |
| Email flooding/duplication           | Notifications                             | Durable queue; dedupe keys; authorized resend; no automation in tests                            |
| Spreadsheet formula injection        | Exports                                   | Prefix formula-leading cells; CSV/XLSX escaping                                                  |
| Excessive student disclosure         | Monitoring                                | Scoped reports; no public exposure; minimal fields; audit exports                                |
| Sensitive audit content              | Audit                                     | No passwords/tokens/HTML payloads; safe identifiers only                                         |
| Insecure media references            | Badge media                               | Existing storage key validation; no external/protected media                                     |

## 2. Authorization model

- Base roles remain ADMIN/FACULTY/STUDENT.
- Delegated permissions extend FACULTY only; ADMIN remains protected and is not assignable.
- Effective permissions = standard faculty baseline + assigned role permissions, restricted by scope (OWN, DEPARTMENT, SCHOOL).
- Scopes are evaluated against class owner, faculty department and resource relations.
- Permission revocation is resolved per request/session refresh; sensitive actions re-check current state.
- UI navigation reflects permissions; server enforcement is independent.

## 3. Rich text security

- Client editor is untrusted input.
- Server sanitization runs on every save/version using a strict allowlist of tags, attributes, URL schemes, fonts, sizes and colors.
- Size limits enforced; content normalized.
- Rendering uses the sanitized HTML only.
- Credential/email/export projections strip formatting to safe plain text.
- Tests include script tags, event handlers, javascript: URLs, style injection, foreignObject/SVG, oversized content.

## 4. Privacy (RA 10173 / NPC guidance)

**Data touched:** student names/IDs, enrollment, assessment eligibility, non-issuance reasons, faculty identity/department, authentication history, temporary credentials, notification metadata, monitoring reports/exports.

**Principles:** minimization, purpose limitation, access control, retention, accountability, secure processing, auditability.

**Controls:**

- Monitoring/non-issuance data is restricted educational records; never public.
- Exports are scoped, audited and formula-safe.
- Temporary credentials are never logged or stored in plaintext; activation links are hashed/single-use.
- Screenshots/tests use synthetic data only.
- No real student data in fixtures, logs, commits or manuals.
- Retention for monitoring reasons and exports follows institutional policy.

**Requires institutional review:** retention period for non-issuance reasons and monitoring exports; DPO approval of the privacy notice for enrollment emails; legal review of monitoring use for faculty compliance.

## 5. Residual risks / owner decisions

- Rich text editor dependency must remain open-source and maintained.
- Delegated approval policy (who may approve which department) needs institutional sign-off.
- Monitoring compliance metrics must not be used as sole misconduct evidence.
- Temporary-credential delivery method (activation link preferred vs temporary password) requires owner confirmation.
- Historical login data may be incomplete; ambiguous accounts need an authorized recovery path.

## FR-S8-010 faculty lifecycle privacy scope (8J.5A)

Added processing: faculty onboarding welcome notifications, activation links, first/last successful login history, login-status classification, assigned-role summaries, delegated suspension/reactivation authority, mandatory administrative suspension reasons, internal remarks, suspension history, session revocation, and suspension/reactivation email delivery.

Controls: activation tokens are hash-only/single-use/48h; suspension reasons are restricted to authorized administrative interfaces and never shown on public credentials; notification emails omit confidential reasons; suspension preserves classes, credentials, signed payloads and public URLs; history is retained for accountability and not exposed to students/public. Institutional DPO/legal review and retention approval remain outstanding; no claim of legal compliance is made.

## FR-S8-011 backup privacy/security scope (8J.6)

Backups contain account rows (including password hashes), academic records, signed credentials, media and audit history. Archives are encrypted at rest with authenticated AES-256-GCM and scrypt-derived keys; web module has no Docker socket, shell or host filesystem access; only a token-bound backup agent can create/verify/delete/download fixed artifacts. The off-site destination is host-only, canonicalized, owner-restricted, checksum-verified, and never selectable through application requests; replication failures stay visible and never overwrite recovery points. Legacy AES-256-CBC/PBKDF2 archives are unauthenticated and require trusted provenance plus operator-only quarantine conversion to GCM. Signing keys are backed up only through the restricted existing script and remain outside Git. Retention/schedules remain configurable; DPO/legal retention, off-site custody, and production approval remain outstanding.
