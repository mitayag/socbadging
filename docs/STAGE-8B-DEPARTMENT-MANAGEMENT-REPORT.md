# STAGE-8B DEPARTMENT MANAGEMENT REPORT

**Work package:** 8B — Centralized Department Management
**Date:** 2 December 2026
**Status:** Implemented and tested locally

## 1. Implemented requirements

- FR-S8-008.1 Dedicated **Departments** navigation item and module.
- FR-S8-008.2 Create, view, edit, archive/restore, delete eligible, search, filter, sort, paginate, dependency validation, duplicate detection, audit.
- FR-S8-008.3 Preserved existing fields/IDs; added optional code, description and head.
- FR-S8-008.4 Centralized reference used by faculty department select; available for delegated scopes/monitoring integration.
- FR-S8-008.5 Destructive deletion blocked when faculty are assigned; no cascades.
- FR-S8-008.6 Existing department names/assignments preserved; no merge.
- Removed the embedded **Manage Departments** panel from Faculty Management.

## 2. Modified files

- `prisma/schema.prisma` — Department code/description/head relation; User back-relation.
- `prisma/migrations/20261202090000_stage8_departments/migration.sql` — additive migration.
- `src/modules/departments/services/department-management-service.ts` — admin CRUD/list/dependency service.
- `src/app/departments/page.tsx`, `src/app/departments/actions.ts` — module UI/actions.
- `src/components/layout/navigation.ts` — Departments admin item.
- `src/app/faculty/page.tsx` — removed embedded department management.
- `src/modules/audit/services/audit-log-service.ts` — department.updated/deleted actions.
- `e2e/stage8-departments.spec.ts`, `src/modules/departments/services/department-management-service.test.ts`, navigation test.

## 3. Database

Additive only:

- `departments.code VARCHAR(50) NULL UNIQUE`
- `departments.description TEXT NULL`
- `departments.head_user_id VARCHAR(191) NULL` (FK to users, `ON DELETE SET NULL`)
- Indexes on code; existing status/name index retained.
- No existing rows rewritten; existing names/IDs intact. Department head/code/description optional for legacy rows.

## 4. UI and navigation

- New `/departments` admin page: create panel, search, status filter, sorting, page size, pagination, edit form, archive/restore confirmation, delete confirmation for unreferenced departments, dependency indicator for referenced departments.
- Sidebar **Departments** item (Admin only).
- Faculty Management no longer contains the embedded department form/list; the department selector remains in faculty create/edit.

## 5. Security and privacy

- All department operations are `requireRole(actor, "ADMIN")`; faculty denial is covered by unit and E2E tests.
- Deletion requires zero assigned faculty; service throws before any delete. No cascade to faculty, accounts, classes, courses, badges, credentials or audit.
- Department head must be an active faculty/administrator.
- All create/update/archive/restore/delete actions write audit records.
- No student data or credentials are touched.

## 6. Tests and actual results

| Test                                                                                     | Result                     |
| ---------------------------------------------------------------------------------------- | -------------------------- |
| Department service unit tests (auth, create/head, dependency delete, delete, pagination) | 6 passed                   |
| Navigation tests                                                                         | 7 passed                   |
| Full unit suite                                                                          | **927 passed / 125 files** |
| Integration suite (MariaDB, 23 migrations)                                               | **159 passed / 23 files**  |
| E2E `stage8-departments.spec.ts` (desktop + mobile)                                      | **4 passed**               |
| Format / lint / typecheck                                                                | PASS                       |
| Production build                                                                         | PASS                       |

E2E covers create → search → edit → archive → restore → delete and faculty denial.

## 7. Known limitations / follow-ups

- Department `code`, `description` and `head` are optional; legacy rows remain null until edited.
- Deletion currently checks faculty dependencies; it must be extended if roles/scopes or monitoring mappings add department references (8C/8G).
- Archived departments remain visible in the faculty department selector (existing behavior) but cannot be newly assigned.
- After screenshots for the Departments page will be captured in the Stage 8H UI audit evidence.

## 8. Owner decisions

None blocking for 8B. Department head semantics and code format may be confirmed by the institution; the implementation uses an optional uppercase code and an active faculty/administrator head.
