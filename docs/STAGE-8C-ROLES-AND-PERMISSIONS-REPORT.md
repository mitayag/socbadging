# STAGE-8C ROLES AND PERMISSIONS REPORT

**Work package:** 8C — Granular Roles and Delegated Permissions
**Date:** 2 December 2026
**Status:** Core RBAC implemented; 8C.1 adds inline delegation, individual grants, CLASS scopes, delegated password reset and permission search. Residual advisories remain (course-level scopes, reset notification email, session invalidation). See `STAGE-8C1-RBAC-COMPLETION-REPORT.md`.

## 1. Implemented requirements

- FR-S8-007.1 Admin-only Roles & Permissions module (`/roles-permissions`): role directory, create/edit/delete custom roles, permission checkboxes, faculty assignments, effective-permission view, protected/system indicators, audit history.
- FR-S8-007.2 Multiple role assignments with OWN, DEPARTMENT and SCHOOL scopes; department-scoped assignments use centralized departments.
- FR-S8-007.3 Least-privilege system roles seeded: Administrator (protected, non-assignable), Standard Faculty, Badge Approver, Department Chairperson, Program Coordinator, Account Support, Custom. Existing faculty receive no new permissions automatically.
- FR-S8-007.4 Permission catalogue covers departments, faculty/student support, badge review/approve/reject, badge library, credentials, monitoring/export, notifications, audit and role management.
- FR-S8-007.5 Deny-by-default server-side checks: role administration is Admin-only; protected roles cannot be assigned/modified/deleted; scopes evaluated per resource; no self-approval; delegated approvers cannot approve their own proposals; cross-department approval is denied; delegated faculty cannot open `/roles-permissions`.
- FR-S8-007.6 The approval queue is visible to delegated reviewers, scoped to their own/department proposals; approval actions enforce the same scope.
- Department deletion now also blocks when role assignments reference the department.

## 2. 8C.1 completion and residual advisories

Implemented in 8C.1: inline faculty role/permission assignment, individual permission grants, CLASS scopes, delegated faculty password reset with rate limiting/session revocation/audit, permission search, role/assignment search, and the faculty delegation page.

Remaining advisories: course-level (non-class) scopes; reset security-notification email; forced session invalidation on permission revocation; one scope per saved delegation set; delegated queue count is global for authorized reviewers; monitoring permission enforcement is deferred to 8G.

## 3. Database

Additive migration `20261202100000_stage8_roles_permissions`:

- `faculty_roles`, `faculty_role_permissions`, `faculty_role_assignments` (scope enum OWN/DEPARTMENT/SCHOOL, optional department FK).
- Unique role+permission; indexes on user/role/department.
- Seed migration `20261202101000_stage8_roles_seed` inserts seven system roles and permissions (idempotent).
- No existing rows, credentials, signatures or public URLs changed. Local DB migrations: 25.

## 4. UI and navigation

- New admin **Roles & Permissions** navigation item and page.
- Role create/edit with grouped permission checkboxes; protected/system roles locked from destructive changes.
- Assignment form: faculty, role, scope, department; assignment table with effective permissions and audited revoke.
- Badge library: delegated reviewers see **Approval Queue**; approve/reject controls appear only with permission; self-approval and cross-department actions are rejected server-side.

## 5. Security

- Admin-only role administration; protected Administrator role cannot be assigned or modified.
- Deny-by-default permission resolver; no implicit elevation for existing faculty.
- Scope checks for OWN, DEPARTMENT and SCHOOL; department archives cannot receive new scoped assignments.
- Self-approval blocked; own proposals cannot be approved/rejected by delegated faculty.
- Role/assignment changes audited (`role.created/updated/deleted/assigned/revoked`).
- Delegated faculty denied `/roles-permissions` (E2E).
- No password hashes/secrets exposed.

## 6. Tests and actual results

| Test                                                                       | Result                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Permission resolver/service unit tests                                     | 7 passed                                                                 |
| Department regression unit tests                                           | 6 passed                                                                 |
| Full unit suite                                                            | **934 passed / 126 files**                                               |
| Integration suite (including delegated approval, department relationships) | **164 passed / 25 files**                                                |
| E2E `stage8-roles.spec.ts` (desktop + mobile)                              | **4 passed** (admin role/assignment; delegated queue; role-admin denial) |
| E2E `stage8-departments.spec.ts` (desktop + mobile)                        | 4 passed                                                                 |
| Format / lint / typecheck                                                  | PASS                                                                     |
| Production build                                                           | PASS                                                                     |

Integration coverage includes in-department delegated approval, out-of-department denial, self-approval denial, and department deletion dependency on role assignments.

## 7. Known limitations / advisories

- Delegated password reset and explicit class/resource scopes are pending; the release remains blocked.
- The effective-permission preview is per assignment, not a single consolidated user view.
- System roles are seeded by migration; if the E2E truncation removes them, custom roles still work (tests create custom roles).
- Delegated queue count is global for authorized reviewers; list/action scope is enforced.
- Role changes are resolved per request; sessions are not forcibly invalidated on permission revocation (documented latency).

## 8. Owner decisions

Role templates and scopes are implemented as least-privilege defaults. The institution should confirm department-chair scope semantics and whether delegated reviewers may act school-wide.
