# HF-09 — Staff / Non-Faculty Accounts, Flexible Role Delegation and v1.2.4 Deployment

**Classification:** Pending production deployment
**Date:** 2026-12-10
**Branch:** `hotfix/staff-role-delegation`
**Baseline:** v1.2.3 — `aaefa040c52888a4801c348829609fa6adacd821`
**Target release:** v1.2.4
**Production:** https://socbadging.hausoc.org

## 1. Scope delivered

- Added a first-class `STAFF` account category using the existing `users` model and existing
  authentication, session, activation, password-recovery and audit infrastructure.
- Added `staff_profiles` (designation, central Department association, biography) as an additive
  table. No existing account, role, assignment, password hash or credential was rewritten.
- Added Staff Management under Administrator navigation: search, status and role filters,
  pagination, add, edit, assign/remove multiple custom roles, reset access, suspend and reactivate.
- Reused the existing custom role framework (`faculty_roles`, `faculty_role_permissions`,
  `faculty_role_assignments`) and extended eligibility to active Faculty **and** Staff accounts.
  Protected system/Administrator roles remain non-delegable; class-scoped assignments are rejected
  for Staff because they have no class ownership.
- Added granular Course Catalog permissions: `catalog.view`, `catalog.create`, `catalog.edit`,
  `catalog.archive`, `catalog.delete`. Course Catalog actions are enforced server-side and require an
  explicit `SCHOOL`-scoped assignment; OWN/DEPARTMENT/COURSE/CLASS scopes never widen to
  institution-wide access.
- Permission-aware Staff navigation and dashboard. Staff with no operational roles see only
  Dashboard and My Account plus an explicit "no administrative responsibilities" message.
- Staff denied class, roster, badge-issuance, Faculty Management, Student Management, Roles &
  Permissions, Backups and Settings surfaces unless explicitly supported by an authorized module.
- Activation and password-reset email wording now distinguishes Staff from Faculty. The existing
  single-use activation token, temporary-password expiry and session invalidation rules are reused.
- Suspension/reactivation revoke sessions, activation tokens and reset tokens, preserve role
  assignments and record audit events.

## 2. Permission identifiers

| Group          | Permission        |
| -------------- | ----------------- |
| Course Catalog | `catalog.view`    |
| Course Catalog | `catalog.create`  |
| Course Catalog | `catalog.edit`    |
| Course Catalog | `catalog.archive` |
| Course Catalog | `catalog.delete`  |

Recommended example role (not auto-created): **Course Catalog Encoder** with `catalog.view`,
`catalog.create`, `catalog.edit` at `SCHOOL` scope.

## 3. Database and migration safety

- Migrations before: 43. After: 44.
- Added `20261210103000_hf09_staff_role_delegation`:
  `ALTER TABLE users MODIFY role ENUM(... 'STAFF' ...)` and create `staff_profiles`.
- Additive only; replayed against a representative restored local database.
- Permission registry additions are code constants and are **not** auto-assigned to existing roles.

## 4. Validation

| Gate                                | Result                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Prettier (`npm run format`)         | Pass                                                                                                        |
| ESLint (`--max-warnings=0`)         | Pass                                                                                                        |
| TypeScript (`tsc --noEmit`)         | Pass                                                                                                        |
| Production build (`next build`)     | Pass                                                                                                        |
| Unit tests                          | 157 files, 1130 tests passed                                                                                |
| Targeted integration tests          | 3 files, 31 tests passed                                                                                    |
| HF-09 Playwright (desktop + mobile) | 6 passed (3 + 3)                                                                                            |
| Existing stale E2E specs            | `management-tables` and one `hf03` assertion fail on baseline drift introduced by HF-05, unrelated to HF-09 |

Security tests assert: Staff receive only custom-role permissions; institution-wide catalog access
requires `SCHOOL` scope; protected Administrator roles stay non-delegable; Staff are denied
class/faculty/staff management pages; removing a role revokes catalog access immediately.

## 5. Production deployment

To be completed after the mandatory release gates and deployment.

## 6. Remaining advisories

1. Extended delegated modules beyond Course Catalog, Monitoring (view), Badge Library (approved
   view) and Faculty Support remain restricted to Administrator/Faculty in this release. The
   permissions remain assignable, but those module surfaces intentionally fail closed for Staff.
2. Two pre-existing Playwright assertions are stale relative to HF-05 (Class Code column and the
   class creation course selector) and fail independently of HF-09.
3. Authenticated production UI acceptance depends on owner-provided production credentials.
