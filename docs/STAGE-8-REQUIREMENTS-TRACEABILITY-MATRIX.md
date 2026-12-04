# STAGE-8 REQUIREMENTS TRACEABILITY MATRIX

Status legend: **Planned** (not yet implemented), **In progress**, **Implemented**, **Tested**, **Deployed** (not applicable to Stage 8 locally).

| Requirement                 | Sub-ID       | Work package    | Implementation area                                                                                                                                      | Tests                                                                                                                                  | Status                                             |
| --------------------------- | ------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| FR-S8-001 Direct issuance   | 001.1–001.9  | 8E              | Direct Issuance UI/action/service, searchable roster selection, result summary                                                                           | Unit: selection persistence/summary; Integration: five-student idempotent issuance; E2E: renamed workflow/UI                           | Implemented / tested with advisories               |
| FR-S8-002 Rich text         | 002.1–002.6  | 8D              | TipTap editor, sanitize-html allowlist, shared renderer, credential plain-text projection                                                                | Unit: sanitize/XSS/plain projection; Integration: lifecycle; E2E: formatted badge/draft delete                                         | Implemented / tested with advisories               |
| FR-S8-003 Deletion/editing  | 003.1–003.6  | 8D              | Draft deletion, version deletion, approved edit, explicit class version adoption                                                                         | Unit: sanitizer; Integration: delete eligibility/adoption; E2E: draft delete                                                           | Implemented / tested with advisories               |
| FR-S8-004 Notifications     | 004.1–004.9  | 8F              | Enrollment/removal queue, worker, templates, login history, roster/import hooks                                                                          | Unit: route/login history; Integration: queue transitions/idempotency/worker; E2E: portal                                              | Implemented / tested with advisories               |
| FR-S8-005 UI audit          | 005.1–005.5  | 8H              | Shared spacing/table/pagination corrections                                                                                                              | Partial E2E; full visual matrix pending                                                                                                | Partial / in progress                              |
| FR-S8-006 Student portal    | 006.1–006.5  | 8F              | `/student/login`, portal-aware auth, maroon branding, student redirects/links                                                                            | Unit: route/portal page/boundary; E2E: both portals + role denial                                                                      | Implemented / tested                               |
| FR-S8-007 Roles/permissions | 007.1–007.7  | 8C/8C.1/Task 01 | RBAC models/services, roles/delegation UI, explicit account grants, class scopes, delegated reset, confidential-history separation                       | Unit: 31 affected; Integration: 31 affected (19 account authorization); E2E: 10 desktop/mobile Task 01 checks                          | Implemented / tested locally (Task 01)             |
| FR-S8-008 Departments       | 008.1–008.6  | 8B              | Department schema/service/UI/nav/integration                                                                                                             | Unit: validation; Integration: dependencies; E2E: CRUD/delete safeguards                                                               | Implemented / tested                               |
| FR-S8-009 Monitoring        | 009.1–009.13 | 8G/8J.4         | Required mappings, scoped monitoring, student drill-down, reasons, CSV/XLSX exports, manual reminders                                                    | Unit/integration; E2E desktop/mobile; isolated reminder delivery                                                                       | Implemented / tested with advisories               |
| FR-S8-010 Faculty lifecycle | 010          | 8J.5/Task 01/02 | Onboarding, suspension/reactivation, automatic temporary expiration, explicit target-account grants, session revocation, confidential-history separation | Unit: 31 affected + expiration templates; Integration: 59 targeted (22 expiration); Mailpit: 1; E2E: 10 Task 01 + 2 Task 02 checks     | Implemented / tested locally (Task 01 and Task 02) |
| FR-020 Audit log            | FR-020       | 8J.8/Task 03    | Backup notification settings, queue, delivery, retry, missed-schedule and off-site failure audits                                                        | Unit: 4 template; Integration: 22 Task 03; Mailpit: 1; E2E: 2 Task 03 checks                                                           | Implemented / tested locally (Task 03)             |
| FR-S8-011 Backup/restore    | B16/B17      | Task 04/05      | Confined off-site replication/integrity/readiness, operator-only legacy CBC inspection and GCM conversion, isolated off-site restoration                 | Unit: 29 targeted; Integration: 34 targeted; operational: 7 groups; Mailpit: 8 messages; actual off-site restore and legacy conversion | Implemented / tested locally (Task 04 and Task 05) |

## Credential integrity gate

| Gate                                 | Requirement       | Evidence                                         | Status                                     |
| ------------------------------------ | ----------------- | ------------------------------------------------ | ------------------------------------------ |
| Existing payload/signature unchanged | FR-S8-002/003/008 | Existing issuance/verification regression suites | Tested (no production pre/post comparison) |
| Public URL/QR/download unchanged     | FR-S8-003/005     | Existing public-credential regression suites     | Tested                                     |
| Revocation/expiration unchanged      | FR-S8-003/009     | Existing status/status-list regression suites    | Tested                                     |

## Role and authorization matrix (target)

| Capability              | Admin | Standard Faculty | Badge Approver | Dept Chair | Account Support | Student |
| ----------------------- | ----- | ---------------- | -------------- | ---------- | --------------- | ------- |
| Departments CRUD        | ✓     | —                | —              | —          | —               | —       |
| Roles/permissions admin | ✓     | —                | —              | —          | —               | —       |
| Approve proposals       | ✓     | —                | ✓ (not own)    | scoped     | —               | —       |
| Reset faculty password  | ✓     | —                | —              | scoped     | scoped          | —       |
| Monitoring              | ✓     | own (if granted) | scoped         | dept       | —               | —       |
| Exports                 | ✓     | scoped           | scoped         | dept       | —               | —       |
| Manage own classes      | ✓     | ✓                | ✓              | ✓          | —               | —       |
| Student portal          | —     | —                | —              | —          | —               | ✓       |

## Explicit target-account authorization matrix (Task 01)

| Capability                       | Admin | Chairperson / Program Coordinator                                                         | Standard Faculty |
| -------------------------------- | ----- | ----------------------------------------------------------------------------------------- | ---------------- |
| Basic authorized account page    | ✓     | Required role permission plus any explicit target-account grant                           | —                |
| Suspend target                   | ✓     | `faculty.suspend` role permission and target grant                                        | —                |
| Reactivate target                | ✓     | `faculty.reactivate` role permission and target grant; Admin-imposed suspensions excluded | —                |
| Confidential history and reasons | ✓     | `faculty.suspension.view` role permission and target grant                                | —                |

Department, course, or class scope alone never grants these account-wide capabilities. Every grant and revocation is audited (FR-020).

All checks are server-side and deny-by-default.

## Stage 8 Task 06 — Playwright closure (D10, D11, D16)

| Checklist item                          | Requirement mapping                       | Implementation                                                                                                                                                                                                             | Verification                                                                                                                      | Status |
| --------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ |
| D10 — Playwright test maintenance       | FR-S8-001/006/007/008/009/010/011, FR-020 | Corrected stale accessible names/roles, `.dashboard-record-meta`, multi-student issuance workflow, separate student portal login, share labels, and the mobile user-menu accessible name. Added scoped role/audit cleanup. | Local suite: 124 discovered, 122 passed, 2 justified skips, 0 failed, 0 flaky (16.7 min). Desktop 62/62; mobile 60/60 applicable. | Tested |
| D11 — Production-only separation        | Release engineering                       | `playwright.config.ts` `testIgnore: ["production/**"]`; production config requires `PRODUCTION_E2E_AUTHORIZED=true` and rejects localhost by default. Dedicated npm scripts documented.                                    | Production inventory 18 tests / 3 files, not executed against local or production. Local discovery reduced from 142 to 124.       | Tested |
| D16 — Complete applicable browser suite | FR-S8-001…011, FR-020                     | Disposable compiled backup agent wired into E2E; deterministic `globalTeardown`; 39-migration disposable database; rate-limit reset per test; one-worker sequencing.                                                       | 122/122 applicable tests passed; security browser regression passed; backup agent `Status: ready`; local `/api/health` HTTP 200.  | Tested |

Evidence: `docs/STAGE-8-TASK-06-PLAYWRIGHT-CLOSURE.md` and `docs/evidence/stage-8j/task-06/`.
