# STAGE 8 TASK 01 — FACULTY AUTHORIZATION CLOSURE

- **Date:** 4 December 2026
- **Base implementation:** `ce625348439a1b5d532672aec964fc5571a8fe77`
- **Requirements:** FR-002, FR-003, FR-020, FR-S8-007, FR-S8-010
- **Classification:** TASK 01 PASSED

## 1. Confirmed root cause

`FacultyAccountAuthorization.permission` already supported explicit permission strings, and the permission catalogue already contained `faculty.suspension.view`. However:

- the Administrator grant service and server action only permitted `faculty.suspend` and `faculty.reactivate`;
- the Faculty Access page loaded `listFacultySuspensionHistory` before rendering any basic account information or action forms;
- that history service correctly required its own explicit `faculty.suspension.view` grant;
- the Administrator interface offered no way to create that viewing grant.

Consequently, an action-authorized Chairperson or Program Coordinator was denied before reaching the authorized suspension/reactivation forms.

## 2. Smallest security-preserving correction

- Added `faculty.suspension.view` to the explicit target-account grant type and Administrator server-action validation.
- Added the viewing option and clear permission descriptions to the Administrator interface. The table identifies the target account, delegated official, permission, effect, grant date, and revoke action.
- Added `getFacultyAccountAccess`, which independently resolves explicit target-account grants and required role permissions for:
  - basic account access;
  - suspension;
  - reactivation;
  - confidential history viewing.
- Changed the Faculty Access page to render only the actions explicitly authorized. Basic account information and action-only access no longer require confidential-history access.
- Kept `listFacultySuspensionHistory` strict: history and administrative reasons are returned only with the required role permission **and** an explicit `faculty.suspension.view` target-account grant.
- Added a confidentiality notice when history is hidden. No history records or reasons are rendered in that state.
- Preserved grant/revoke audit records and all existing action-level authorization checks.

No Program Management module, broader role authority, schema change, or migration was introduced.

## 3. Files changed for this correction

- `src/modules/faculty/services/faculty-lifecycle-service.ts`
- `src/modules/faculty/services/faculty-account-authorization.integration.test.ts` — new
- `src/modules/faculty/services/faculty-lifecycle.integration.test.ts`
- `src/modules/identity/services/current-actor.test.ts`
- `src/app/faculty/[userId]/suspension/actions.ts`
- `src/app/faculty/[userId]/suspension/page.tsx`
- `e2e/db.ts`
- `e2e/stage8-final-uat.spec.ts`
- `docs/STAGE-8-REQUIREMENTS-TRACEABILITY-MATRIX.md`
- `docs/STAGE-8J-RELEASE-GATE-CHECKLIST.md`
- `docs/STAGE-8-TASK-01-FACULTY-AUTHORIZATION-CLOSURE.md`
- `docs/evidence/stage-8j/task-01/results.json`
- `docs/evidence/stage-8j/task-01/*.png`

Earlier UAT evidence, the three operator scripts, ADCMS, unrelated backup work, and other preserved working-tree changes were not reverted or deleted.

## 4. Integration acceptance

Executed through the established Compose MariaDB/Vitest integration service:

| Suite                                    | Result                                        |
| ---------------------------------------- | --------------------------------------------- |
| New explicit account authorization tests | **19 passed**                                 |
| Existing faculty lifecycle tests         | **5 passed**                                  |
| Existing delegated password-reset tests  | **4 passed**                                  |
| Existing delegated badge-approval tests  | **3 passed**                                  |
| **Total**                                | **4 files / 31 tests passed in 6.60 seconds** |

The 19 new tests cover:

1. viewing grant;
2. suspension grant;
3. reactivation grant;
4. revocation of all three grants;
5. Chairperson access through `department-chair`;
6. Program Coordinator access through `program-coordinator`;
7. delegated suspension without confidential-history access;
8. delegated reactivation;
9. same-department unauthorized target denial;
10. department scope without explicit authority;
11. revoked authorization denial;
12. Standard Faculty without required role permission;
13. self-suspension denial;
14. Administrator target protection;
15. higher-privileged target protection;
16. Administrator-imposed suspension override denial;
17. confidential history denial with action-only access preserved;
18. unauthenticated direct server-action denial without record mutation; and
19. grant/revoke audit actor, entity, and permission context.

Requirement 20 was verified by the existing delegated approval and password-reset suites listed above; those permissions remain functional.

## 5. Browser acceptance

Final consolidated command: targeted `e2e/stage8-final-uat.spec.ts` through the established disposable Playwright environment.

| Viewport  | Result                          |
| --------- | ------------------------------- |
| Desktop   | **5/5 passed**                  |
| Mobile    | **5/5 passed**                  |
| **Total** | **10/10 passed in 1.5 minutes** |

### Administrator

- Opened Faculty Management and explicit account authorization management.
- Granted viewing, suspension, and reactivation permissions to a designated official for a selected target.
- Verified all three rows and their descriptions.
- Revoked all three permissions and verified their removal.
- Evidence: `administrator-grants-{desktop,mobile}.png` and `administrator-revocations-{desktop,mobile}.png`.

### Chairperson — A12

- Logged in through the staff portal.
- Opened the explicitly authorized target and its permitted history.
- Suspended and reactivated the target; verified `SUSPENDED` and `ACTIVE` states.
- Verified an unauthorized same-department target remained inaccessible.
- Evidence: `chairperson-suspended-{desktop,mobile}.png`.

### Program Coordinator — A13 / D12

- Opened the authorized Faculty Access page without the previous error.
- Suspended and reactivated with action-only grants while confidential history remained hidden.
- Granted explicit viewing separately and verified authorized history became visible.
- Verified same-department unauthorized target denial.
- Verified Administrator-imposed suspension override remained denied.
- Revoked all three grants, verified zero remaining grant rows, and verified a fresh target-page request was denied.
- Evidence: `program-coordinator-grants-*`, `program-coordinator-authorized-*`, `program-coordinator-admin-protection-*`, and `program-coordinator-revoked-*` for desktop and mobile.

### Confidential history — A14

Integration test 17 and the Program Coordinator browser workflow confirm that action-only delegates can perform authorized actions without reading history or administrative reasons. Explicit viewing grants reveal history; revoked/missing viewing grants keep it hidden.

## 6. Targeted regression and runtime results

| Check                            | Result                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------ |
| Prettier                         | PASS                                                                           |
| ESLint, zero warnings            | PASS                                                                           |
| TypeScript, `tsc --noEmit`       | PASS                                                                           |
| Affected unit tests              | **4 files / 31 tests passed**                                                  |
| Affected integration tests       | **4 files / 31 tests passed**                                                  |
| Targeted desktop Playwright      | **5/5 passed**                                                                 |
| Targeted mobile Playwright       | **5/5 passed**                                                                 |
| Production build, Next.js 16.4.6 | PASS                                                                           |
| Local migration count            | **37; no new migration**                                                       |
| Local `/api/health`              | `readiness=ready`, database/signer/notifications ready, worker heartbeat fresh |

The complete Stage 8 regression suite was not repeated. No external email, production access, production migration, deployment, push, merge, or release tag occurred.

## 7. Checklist closure

| Item                                                    | Status   | Evidence                                                                 |
| ------------------------------------------------------- | -------- | ------------------------------------------------------------------------ |
| A12 — Delegated Chairperson suspension and reactivation | **PASS** | Integration tests 5/7/8 and desktop/mobile Chairperson UAT.              |
| A13 — Program Coordinator authorization correction      | **PASS** | Integration tests 6–19 and desktop/mobile Program Coordinator UAT.       |
| A14 — Explicit suspension history viewing permissions   | **PASS** | Integration tests 1/4/17/19 and action-only/view/revoked browser states. |
| D12 — Program Coordinator desktop and mobile UAT        | **PASS** | Consolidated 10/10 targeted Playwright result and Task 01 screenshots.   |

## 8. Remaining defects

No remaining defect was found in the Task 01 delegated authorization workflow. Existing non-fatal React hydration and destination-stream warnings were observed during Playwright execution and remain outside this task's authorization scope; they were not used to weaken or skip any authorization assertion.

Machine-readable results and all screenshots are under `docs/evidence/stage-8j/task-01/`.
