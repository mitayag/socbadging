# STAGE-8 REQUIREMENTS TRACEABILITY MATRIX

Status legend: **Planned** (not yet implemented), **In progress**, **Implemented**, **Tested**, **Deployed** (not applicable to Stage 8 locally).

| Requirement                 | Sub-ID       | Work package | Implementation area                                                                    | Tests                                                                                                   | Status  |
| --------------------------- | ------------ | ------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------- |
| FR-S8-001 Direct issuance   | 001.1–001.9  | 8E           | Class issued page/actions, issuance service, selection UI, result summary              | Unit: selection/eligibility/duplicates; Integration: multi-issue; E2E: select 5/issue/persist selection | Planned |
| FR-S8-002 Rich text         | 002.1–002.6  | 8D           | Editor components, sanitizer, HTML columns, renderer, credential plain-text projection | Unit: sanitize/convert; Integration: version snapshots; E2E: formatted badge + XSS                      | Planned |
| FR-S8-003 Deletion/editing  | 003.1–003.6  | 8D           | Badge library service/actions/UI, version adoption                                     | Unit: delete eligibility/version; Integration: credential integrity; E2E: draft delete/revision         | Planned |
| FR-S8-004 Notifications     | 004.1–004.9  | 8F           | Enrollment services/import, notification outbox/worker/templates, auth history         | Unit: decision matrix/dedupe; Integration: queue/retry; E2E: welcome/removal                            | Planned |
| FR-S8-005 UI audit          | 005.1–005.5  | 8H           | Shared CSS/components, all routes                                                      | Playwright viewports/zoom, overflow/overlap, screenshots                                                | Planned |
| FR-S8-006 Student portal    | 006.1–006.5  | 8F           | `/student/login`, auth action, branding, redirects                                     | E2E: both portals, role denial; security: open redirect                                                 | Planned |
| FR-S8-007 Roles/permissions | 007.1–007.7  | 8C           | RBAC models/services, Roles & Permissions UI, authorization integration                | Unit: permission evaluation; Integration: scopes; E2E: delegation/negative tests                        | Planned |
| FR-S8-008 Departments       | 008.1–008.6  | 8B           | Department schema/service/UI/nav/integration                                           | Unit: validation; Integration: dependencies; E2E: CRUD/delete safeguards                                | Planned |
| FR-S8-009 Monitoring        | 009.1–009.13 | 8G           | Requirement/deadline/reason models, monitoring services/UI/reports/exports/dashboard   | Unit: calculations/deadlines/eligibility; Integration: datasets; E2E: drill-down/export denial          | Planned |

## Credential integrity gate

| Gate                                 | Requirement       | Evidence                                               | Status  |
| ------------------------------------ | ----------------- | ------------------------------------------------------ | ------- |
| Existing payload/signature unchanged | FR-S8-002/003/008 | Pre/post issuance hash comparison + verification suite | Planned |
| Public URL/QR/download unchanged     | FR-S8-003/005     | Representative credentials before/after                | Planned |
| Revocation/expiration unchanged      | FR-S8-003/009     | Status/status-list tests                               | Planned |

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

All checks are server-side and deny-by-default.
