# HF-09 — Staff / Non-Faculty Accounts, Flexible Role Delegation and v1.2.4 Deployment

**Classification:** HF-09 COMPLETE WITH ADVISORIES — v1.2.4 DEPLOYED — OWNER ACCEPTANCE PENDING
**Date:** 2026-12-10
**Branch:** `hotfix/staff-role-delegation`
**Baseline:** v1.2.3 — `aaefa040c52888a4801c348829609fa6adacd821`
**Release:** v1.2.4 — https://github.com/mitayag/socbadging/releases/tag/v1.2.4
**Deployed commit:** `966f18be85f35a97e3d71d2750647d90a9004167`
**Production:** https://socbadging.hausoc.org
**Elapsed execution:** approximately 50 minutes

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
| GitHub Quality CI (`966f18b`)       | Success — run `48460166793`                                                                                 |
| Existing stale E2E specs            | `management-tables` and one `hf03` assertion fail on baseline drift introduced by HF-05, unrelated to HF-09 |

Security tests assert: Staff receive only custom-role permissions; institution-wide catalog access
requires `SCHOOL` scope; protected Administrator roles stay non-delegable; Staff are denied
class/faculty/staff management pages; removing a role revokes catalog access immediately.

## 5. Production deployment

- Verified baseline: `aaefa04`, v1.2.3 images, migrations 43, health ready.
- Fresh encrypted backup `backup-2026-12-10T02-57-00-109Z-2b6ffb68.enc`, 8,794,757 bytes,
  SHA-256 `087065ec61b4e217acebba20ff3b5847b08ceec07b8c09e1be3d47df9b9c9959`, verified
  (`mediaEntries` 24).
- Signing-key backup `/var/lib/hau-soc-backups/signing-key-hf09-2026-12-10T02-57-27`,
  encrypted archive SHA-256 `96d95af6f17456431d54bd77584c375efb804864a97e35f6b44346eeb5738c2f`.
- Isolated restore into `hau-soc-badging-drill` matched every count and fingerprint exactly. The
  established systemd `PrivateTmp=true` agent-drill limitation persists, so the direct
  decrypt/verify/restore-script procedure was used; systemd isolation was not weakened.
- Deployed images: `hau-soc-badging-web:v1.2.4-966f18b`,
  `hau-soc-badging-worker:v1.2.4-966f18b`, `hau-soc-badging-migrate:v1.2.4-966f18b`.
  Database, signer, media, secrets, SMTP/Brevo configuration and reverse proxy were preserved.
- Migration applied once: 43 → 44.
- Rollback images retained: v1.2.3 web and v1.2.1 worker. Build/prune operations restored backup
  storage headroom (`BACKUP_MIN_FREE_BYTES = 5 GiB`).
- GitHub release published with the annotated tag `v1.2.4` on the deployed application commit.
  Consistent with v1.2.1–v1.2.3, the release tag lives on the hotfix branch; `main` remains the
  legacy baseline and was not altered.

### Production smoke

| Check                                    | Result                        |
| ---------------------------------------- | ----------------------------- |
| Public HTTPS `/api/health`               | 200, readiness `ready`        |
| Database / worker / signer / backup      | all ready                     |
| Migration count                          | 44                            |
| `STAFF` enum + `staff_profiles`          | present                       |
| Course Catalog permission keys in bundle | present                       |
| Public credential page and API           | 200                           |
| Login page                               | 200                           |
| Signing key ID                           | unchanged (`staging-2026-11`) |

Post-deployment integrity diff against the pre-deployment snapshot shows only the migration count
changed (43 → 44). Users, password hashes, roles, role permissions, assignments, courses, classes,
enrollments, badge definitions, versions, issuances, signing keys and audit-log count are identical.

## 6. Remaining advisories

1. Authenticated production UI acceptance was not executed: no approved active production test
   credentials were provided. No production account was created and no personal Administrator
   credential was used. Staff and Course Catalog flows passed locally against a disposable database.
2. Extended delegated modules beyond Course Catalog, Monitoring (view), Badge Library (approved
   view) and Faculty Support remain restricted to Administrator/Faculty in this release. The
   permissions remain assignable, but those module surfaces intentionally fail closed for Staff.
3. Two pre-existing Playwright assertions are stale relative to HF-05 (Class Code column and the
   class creation course selector) and fail independently of HF-09.
4. Off-site backup replication remains unconfigured; the backup-agent HTTP drill endpoint still
   fails under `PrivateTmp=true` (direct restore scripts pass).
5. Pre-existing signer key display name `staging-2026-11` is unchanged.

## 7. Owner acceptance checklist

- [ ] Sign in as Administrator and open **Staff Management**.
- [ ] Create a Staff account with a designation and department.
- [ ] Create a **Course Catalog Encoder** custom role with View/Add/Edit at School-wide scope and assign it.
- [ ] Sign in as the Staff account; confirm only Dashboard, Course Catalog and My Account are shown.
- [ ] View, search, create and edit a course; confirm Archive/Delete are hidden without permission.
- [ ] Confirm the Staff account cannot open Classes, Faculty Management, Student Management,
      Roles & Permissions, Backups or Settings.
- [ ] Remove the role; confirm Course Catalog access is revoked immediately.
- [ ] Confirm existing Administrator and Faculty workflows are unchanged.
- [ ] Confirm backup-agent health shows `storage: ready` after future deployments.
