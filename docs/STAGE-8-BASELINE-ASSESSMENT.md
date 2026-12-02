# STAGE-8 BASELINE ASSESSMENT

**Project:** HAU SOC Digital Skills Badging System
**Stage:** Stage 8 — Release 2
**Assessment date:** 2 December 2026
**Branch:** `feature/stage-8-release-2`
**Base:** `release/v0.5.0-rc.1` @ `d283712`
**Formal baseline:** `v1.0.0` @ `c64038b`
**Production:** https://socbadging.hausoc.org (not modified)

## 1. Repository state

| Item                                    | Value                                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Working tree                            | Clean except the three preserved operator scripts                                                           |
| Untracked operator scripts              | `reports/PHASE-A-OPERATOR-INSPECTION.sh`, `PHASE-B-INSTALL-BREVO-SECRET.sh`, `PHASE-F-OPERATOR-RECOVERY.sh` |
| Stage 8 branch                          | `feature/stage-8-release-2` (created from the release branch)                                               |
| Application code difference vs `v1.0.0` | **None** (`src`, `prisma`, build/deploy files identical)                                                    |
| Prior release classification            | PRODUCTION ACCEPTED WITH ADVISORIES                                                                         |
| Production changes during assessment    | None                                                                                                        |

## 2. Technology stack (reuse, no replacement)

- Next.js 16.4.3 (App Router, server actions), React 19, TypeScript 6.
- Prisma 7 + MariaDB 11.8, 22 migrations at baseline.
- Server-rendered UI with shared CSS design tokens (`src/app/globals.css`).
- Session-cookie authentication; Argon2id password hashing; server-side role/ownership policies.
- Dedicated signer service, Ed25519 / `eddsa-rdfc-2022`, signed status lists.
- Durable notification outbox + worker (`notification_deliveries`), Mailpit for local testing, Brevo SMTP in production.
- Vitest unit/integration tests, Playwright E2E, Docker Compose.

## 3. Existing modules and ownership

| Area             | Existing behavior                                       | Reuse for Stage 8                           |
| ---------------- | ------------------------------------------------------- | ------------------------------------------- |
| Authentication   | Staff/student login, sessions, recovery, activation     | Student portal split, first-login tracking  |
| Roles            | ADMIN, FACULTY, STUDENT; server-side checks             | Delegated permissions and scopes            |
| Faculty/students | Admin CRUD, invitations, resets, status                 | Delegation, account support                 |
| Departments      | Name/status embedded in faculty management              | Centralized module + extensions             |
| Classes/rosters  | Faculty-owned classes, add/import/remove                | Enrollment notifications                    |
| Badge library    | Definitions, immutable versions, approvals, assignments | Rich text, draft deletion, approved editing |
| Issuance         | Individual + CSV/XLSX batch, signer, outbox, audit      | Multi-student direct issuance               |
| Verification     | Public page/JSON-LD/QR/status list                      | Preserve signatures and URLs                |
| Notifications    | Badge issued/revoked outbox and worker                  | Enrollment/removal/reminder types           |
| Monitoring       | Dashboard stats, issued list                            | Compliance reporting and exports            |

## 4. Route inventory

- **34 pages** and **27 API routes** (see `STAGE-8-UI-ROUTE-INVENTORY.md`).
- Administrator pages: dashboard/activity, faculty, students, classes, catalog, library, issued, credentials, notifications, audit, settings.
- Faculty pages: dashboard, classes, roster, class badges, class issued, issued list/detail, library/proposals.
- Student pages: overview, wallet, detail, notifications, profile, help, activation, recovery, change password.
- Public pages: login, credential verification; issuer/status-list APIs.

## 5. Baseline test results (actual)

| Gate                                                       | Result                     |
| ---------------------------------------------------------- | -------------------------- |
| `npm run format`                                           | PASS                       |
| `npm run lint`                                             | PASS                       |
| `npm run typecheck`                                        | PASS                       |
| Unit tests                                                 | **921 passed / 124 files** |
| Integration tests (disposable MariaDB 11.8, 22 migrations) | **159 passed / 23 files**  |
| Production build                                           | PASS                       |
| Migrations                                                 | 22 applied, 0 pending      |

## 6. Baseline visual evidence

Sixteen v1.0.0 screenshots were copied from the approved user-manual set into
`docs/evidence/stage-8-baseline/` (dashboard, faculty/students, classes, catalog, library,
badge detail, issued/credential detail, roster, class badges, class issued, student portal,
login, public verification). They are the "before" evidence for the FR-S8-005 UI audit.

## 7. Stage 7 advisories carried forward

- No live post-deployment credential issuance or external email acceptance evidence.
- Two historical FAILED notification records (26 Nov 2026) were not resent.
- Three legacy backfilled badge definitions lack approval provenance.
- Archived STAGE7 test data and suspended test accounts are retained for auditability.
- The runtime package version remains `0.5.0-rc.1`; `v1.0.0` is the formal tag.
- Multi-recipient batch commit was not exercised; single-recipient batch succeeded.

## 8. Gaps identified for Stage 8

1. Single-select issuance UI; no searchable multi-student direct issuance.
2. Plain-text badge content; no safe rich text or sanitized rendering.
3. No draft deletion; approved editing requires manual version creation only.
4. No enrollment/removal notifications or first-successful-login tracking.
5. Confirmed spacing defects on My Classes and Issued Badges; no system-wide audit.
6. One shared login page; no distinct student maroon portal.
7. No delegated faculty roles/permissions/scopes.
8. Department management embedded in Faculty Management; no dedicated module.
9. No course badge requirement model or issuance-compliance monitoring.

## 9. Assumptions and owner decisions

- Use only open-source (MIT/Apache) dependencies; no paid editor service.
- Preserve the existing credential format and signatures; rich text is an additive presentation layer with plain-text credential projections.
- Admin remains the protected approver unless delegated approval is explicitly granted.
- Existing faculty receive no new elevated permissions by default.
- Required badges must be explicitly configured per course/grading period; approved badges are not automatically mandatory.
- Deadlines are institutional configuration, not hard-coded dates.
- Historical login history may be incomplete; first-time credential delivery must be conservative.
