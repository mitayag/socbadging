# STAGE-8C1 RBAC COMPLETION REPORT

**Work package:** 8C.1 — RBAC Completion and Remediation
**Date:** 2 December 2026
**Status:** Core completion implemented and tested; residual advisories documented. 8C remains provisionally accepted, not fully complete.
**Local application:** http://127.0.0.1:3000 (healthy, 26 migrations)

## 1. Implemented

### 1.1 Inline faculty role/permission assignment

- Faculty creation form now includes delegated role checkboxes, grouped individual permission picker, scope (OWN/DEPARTMENT/CLASS/SCHOOL), department and explicit class.
- Faculty creation + role assignments + individual grants are created in one transaction (`createFaculty` → `applyDelegation`).
- Faculty row action **Roles** links to `/faculty/[userId]/delegation`, which shows current effective permissions and allows replacing roles/grants/scopes (audited).
- Faculty remain `FACULTY`; Administrator role cannot be selected.

### 1.2 Delegated faculty password reset

- New `/faculty-support` page for Administrators and faculty with `faculty.password.reset`.
- Service `resetFacultyAccessDelegated`: target must be FACULTY; Administrator/out-of-scope targets denied; rate-limited (`reset` policy); password hashed; sessions/reset tokens revoked; session version incremented; audited (`faculty.access_reset_delegated`).
- Cannot view passwords/hashes or change roles through the reset workflow.
- No external email sent; security notification email is an advisory.

### 1.3 Explicit resource scopes

- `RoleScope` extended with **COURSE** and **CLASS**; `courseId` and `classId` added to role assignments and individual grants.
- Individual grants table `faculty_permission_grants` supports permissions, scope, department, class.
- Permission evaluation: union of role permissions + individual grants; resource is allowed when any assignment matches: SCHOOL, DEPARTMENT, COURSE, CLASS, or OWN. No deny rules; explicit course and class matches are tested. Course scope is enforced in badge review/queue checks and delegated faculty support target selection.
- Department deletion now blocks when role assignments or permission grants reference it.
- Scope precedence documented in `STAGE-8-AUTHORIZATION-MATRIX.md`.

### 1.4 Permission search and usability

- Client permission picker with live search over grouped permissions.
- Role/assignment search on `/roles-permissions`.
- Effective-permission summary on the delegation page and assignment table; scope indicators; empty states.
- Existing table/form spacing retained.

### 1.5 Security validation

- Deny-by-default authorization; Admin-only role administration; protected Administrator role.
- No self-escalation or self-grant; no self-approval; cross-department and cross-class denials tested.
- Delegated reset restrictions tested (in-scope, out-of-scope, Admin target, permissionless actor).
- Role/permission changes audited; revocation resolved per request (no forced session logout — advisory).

## 2. Database

Migration `20261202110000_stage8c1_resource_scopes` (local 26 migrations):

- `faculty_permission_grants` table; `faculty_role_assignments.class_id`; `RoleScope` adds `CLASS`.
- Additive only; no existing credential, signature, URL, account or department rows changed.
- Local DB: 26 applied migrations; production remains at 22 and untouched.

## 3. Tests (actual)

| Gate                                    | Result                                                |
| --------------------------------------- | ----------------------------------------------------- |
| Format / lint / typecheck               | PASS                                                  |
| Unit                                    | **932 passed / 127 files**                            |
| Integration (MariaDB, 26 migrations)    | **184 passed / 30 files**                             |
| E2E roles/delegation (desktop + mobile) | **6 passed**                                          |
| E2E departments (desktop + mobile)      | 4 passed                                              |
| Production build                        | PASS                                                  |
| Local health                            | ready; DB/signer/notifications ready; heartbeat fresh |

Integration coverage includes CLASS-scoped individual grants, delegated reset positive/negative (out-of-scope, Administrator target, permissionless), session revocation, audit, and department dependency on grants.

E2E coverage: admin creates role + assigns; delegated faculty sees review queue, cannot open role administration or faculty support without reset permission; admin creates faculty with an inline delegated role and edits delegation; screenshots captured.

## 4. Acceptance criteria

| #   | Criterion                                | Result                                                                         |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | Assign roles while creating faculty      | PASS (E2E)                                                                     |
| 2   | Modify roles while editing faculty       | PASS (delegation page + E2E save)                                              |
| 3   | Delegated approval without Administrator | PASS (E2E + integration)                                                       |
| 4   | Authorized faculty reset within scope    | PASS (integration; page)                                                       |
| 5   | Unauthorized reset denied                | PASS (integration)                                                             |
| 6   | Protected Admin privileges inaccessible  | PASS (unit/integration)                                                        |
| 7   | Authorization/regression tests pass      | PASS (935/168/6/4)                                                             |
| 8   | Resource scopes + permission search      | PASS for CLASS scope and permission search; course-level scope not implemented |
| 9   | Local app healthy/available              | PASS — http://127.0.0.1:3000                                                   |

## 5. Screenshots

`docs/evidence/stage-8/8c/`:

- `roles-permissions-{desktop,mobile}.png`
- `faculty-delegation-{desktop,mobile}.png`
- `faculty-support-{desktop,mobile}.png`

## 6. Residual advisories

- Course and class scopes are supported; arbitrary resource scopes beyond these are not.
- Delegated reset does not send a security-notification email; session revocation and audit are implemented.
- Permission revocation is effective per request; existing sessions are not forcibly logged out.
- Editing delegations uses a dedicated delegation page linked from Faculty Management, not inline inside the edit dialog.
- One scope applies to all roles/grants saved together; multiple scopes require separate saves.
- Delegated queue count is global for authorized reviewers; list/actions are scoped.
- Monitoring permission enforcement remains in 8G.

## 7. Local app and Git

- Local: http://127.0.0.1:3000 (26 migrations, healthy).
- ADCMS proxy remains stopped; no ADCMS source/config/db/volume changes.
- Branch `feature/stage-8-release-2`; no push/merge/tag; production untouched.
