# STAGE-8 IMPLEMENTATION PLAN

## 1. Approach

Enhance the existing Next.js/Prisma/MariaDB application. No framework replacement. Additive schema changes with migrations; preserve every issued credential, signature and public URL. Implement in the work-package order below, running tests and updating reports at each gate.

## 2. Work packages

| Package                           | Scope                                                                                        | Depends on               | Primary deliverables                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------ |
| 8A Baseline                       | Repo/route/schema inventory, tests, visual baseline, plans                                   | —                        | 9 assessment docs, baseline evidence                   |
| 8B Departments                    | Central module, schema extensions, CRUD, safeguards, nav                                     | 8A                       | Departments page/service/migration/tests/report        |
| 8C Roles & permissions            | RBAC models, resolver, scopes, module, delegation                                            | 8B (department scopes)   | Roles & Permissions UI, authz enforcement/tests/report |
| 8D Badge lifecycle + rich text    | Editor, sanitizer, rendering, HTML fields, draft delete, approved revision, version adoption | 8C (approval delegation) | Editor/renderer, schema, UI/actions/tests/report       |
| 8E Direct issuance                | Searchable multi-select table, server multi-issue, results                                   | 8C (scopes)              | UI/service/tests/report                                |
| 8F Student portal + notifications | Maroon portal, auth split, first-login tracking, enrollment/removal outbox                   | 8E (enrollment flows)    | Routes/templates/worker/tests/report                   |
| 8G Monitoring                     | Requirements, deadlines, reasons, dashboards, reports/exports                                | 8C/8B, 8F                | Services/UI/export/tests/report                        |
| 8H UI audit                       | Shared spacing/components, all-route visual verification                                     | 8B–8G                    | CSS/components, before/after evidence/report           |
| 8I Integrated validation          | Regression/security/privacy/credential integrity/performance/docs                            | all                      | Final reports, release readiness                       |

## 3. Database strategy

- One additive migration per work package where practical.
- New tables/columns nullable or defaulted; no destructive changes.
- Backfill only safe, idempotent data (e.g., system role templates).
- Never rewrite `badge_issuances`, `signed_credential_json`, `public_id`, signing keys, status allocations, notifications or audit logs.
- Rich text stored in new nullable HTML columns; existing plain-text columns remain the canonical credential projection.
- Test migrations against a disposable MariaDB snapshot and verify credential hashes before/after.

## 4. Authorization strategy

- Introduce a permission resolver that combines the existing ADMIN/FACULTY role with delegated role assignments and scopes.
- Keep Admin as a protected, non-assignable system role.
- Default existing faculty to Standard Faculty (no new elevation).
- Enforce in services/actions/APIs/exports; UI hiding is not a control.
- Add positive and negative tests for every delegated permission and scope.
- Document permission revocation latency (resolved per request/session refresh).

## 5. Rich text strategy

- Use a maintained open-source editor (MIT) with only open-source extensions.
- Save sanitized HTML plus a plain-text projection for credentials, email and exports.
- Server-side sanitize with a strict allowlist; escape legacy plain text.
- Render with a shared sanitized renderer; no `dangerouslySetInnerHTML` for untrusted content without sanitization.
- Keep signed credential payloads unchanged; rich text affects presentation and new snapshots only.

## 6. Notification strategy

- Extend the existing outbox/worker rather than creating a second delivery system.
- Add enrollment/removal/reminder types with idempotency keys.
- Queue only after the enrollment/removal transaction commits.
- Use activation links for first-time students where possible; otherwise temporary passwords with forced change, expiry and no plaintext logging.
- Use Mailpit/local capture in tests; no external email.

## 7. Monitoring strategy

- Explicit `CourseBadgeRequirement` (course + badge + grading period + required flag + term).
- Configurable `IssuanceDeadline`; no hard-coded dates.
- Reuse `ClassBadgeAssignment`, `ClassStudent`, `BadgeIssuance` and eligibility/reason records.
- Compute unique-student metrics with distinct queries; avoid N+1.
- Scope every query/export by effective permissions.
- Distinguish coverage from eligibility-based compliance; show "unknown" when eligibility is unavailable.

## 8. Testing and gates

Per package: format, lint, typecheck, unit, integration, focused E2E, production build. Final: full regression, security negative tests, credential integrity, migration validation, responsive/accessibility, performance with synthetic volumes, privacy review.

## 9. Documentation

Per work package report (8A–8I, 8 final reports), requirements/authorization/privacy updates, and updated administrator/faculty/student manuals with actual screenshots from the isolated environment.

## 10. Safety

No production deployment, migration, credential issuance, revocation, password reset or external email. All work in the local isolated environment. Git commits remain local until owner approval.
