# STAGE-8 REQUIREMENTS

**Release:** Stage 8 — Release 2
**Source:** Owner-approved enhancement brief
**Identifiers:** FR-S8-001 … FR-S8-009

## FR-S8-001 — Searchable multiple-student direct badge issuance

- FR-S8-001.1 Rename Individual Issuance to **Direct Badge Issuance**.
- FR-S8-001.2 Badge selector plus searchable student table (ID, name, full name; case-insensitive; surname sort).
- FR-S8-001.3 Checkboxes, page and filtered select-all with explicit scope, clear selection, selected counter, review.
- FR-S8-001.4 Columns: Select, Student ID, Student Name, Enrollment Status, Badge Status.
- FR-S8-001.5 Selection persists across paging and filtering; duplicate selection prevented; hidden selections always counted.
- FR-S8-001.6 Server-side eligibility: active enrollment, active/approved badge, class ownership/delegation, duplicate/revoked/expired policy.
- FR-S8-001.7 Multi-student issuance reuses signing, outbox, audit; CSV/XLSX batch retained.
- FR-S8-001.8 Result summary: issued, failed, skipped, duplicate/ineligible, reasons.
- FR-S8-001.9 Idempotency against refresh/double submit/concurrency; email failure must not roll back issuance.

**Acceptance:** five eligible students issued one badge in one confirmed operation without a spreadsheet; signing/verification/notification/authorization preserved.

## FR-S8-002 — Rich text for badge content

- FR-S8-002.1 Secure WYSIWYG editor for description, skills/competencies and assessment criteria in all badge create/edit/proposal/version workflows.
- FR-S8-002.2 Formatting: paragraphs, headings, bold/italic/underline/strike, color/highlight, lists, indentation, alignment, links, tables, undo/redo, clear, paste, preview.
- FR-S8-002.3 Server-side allowlist sanitization; no scripts, unsafe attributes/URLs, external resources, CSS attacks, injection, oversized payloads.
- FR-S8-002.4 Consistent rendering across class/library/faculty/admin/student/public views and safe plain-text projections for credentials/email/exports.
- FR-S8-002.5 Backward-compatible plain-text rendering; existing versions, snapshots and signatures unchanged.
- FR-S8-002.6 Maintained open-source editor; no paid dependency without owner approval.

**Acceptance:** formatted badge content renders as headings/lists/paragraphs; malicious content cannot execute anywhere.

## FR-S8-003 — Draft deletion and approved badge editing

- FR-S8-003.1 Delete eligible drafts with confirmation, ownership/auth checks, dependency checks, audit and safe artwork handling.
- FR-S8-003.2 Never delete issued credentials, approved historical versions or referenced media.
- FR-S8-003.3 Explicit Edit for approved badges creates a new draft version; the approved version remains available.
- FR-S8-003.4 New version goes through review/approval; issued credentials keep their original version and signature.
- FR-S8-003.5 Safe adoption of a newly approved version in class assignments; never silently change assignments or credentials.
- FR-S8-003.6 Delegated approvers cannot approve their own proposals; all decisions audited.

**Acceptance:** editing an approved badge creates a new version while old credentials remain valid; eligible drafts delete safely.

## FR-S8-004 — Enrollment and removal notifications

- FR-S8-004.1 Welcome notification after successful enrollment (individual, multi, CSV/XLSX, re-enrollment).
- FR-S8-004.2 Welcome content: branding, student, course/section/faculty, term, portal URL, access instructions, non-official-record disclaimer.
- FR-S8-004.3 First-time credentials only when no successful student-portal login has ever occurred; track first/last successful login persistently.
- FR-S8-004.4 Decision matrix enforced (no account/never logged in → credentials; previously logged in → no credentials; removal → removal only).
- FR-S8-004.5 Activation link preferred; temporary credentials require change-at-first-login, expiry, no plaintext storage/logging.
- FR-S8-004.6 Existing account history reconciled conservatively; ambiguous accounts are not auto-classified as first-time.
- FR-S8-004.7 One account per student; no duplicate accounts/passwords/activation/notifications.
- FR-S8-004.8 Removal notification with course/section/effective date/impact/support; no account/badge/credential deletion.
- FR-S8-004.9 Durable queue, attempts, retries, idempotency, provider status, audit; no external email in tests.

**Acceptance:** first-time student receives access instructions; previously logged-in student receives notification only; removal notification leaves credentials and account intact; bulk imports avoid duplicates.

## FR-S8-005 — System-wide UI/UX layout audit

- FR-S8-005.1 Audit every route for margins, spacing, hierarchy, controls, counts, tables, pagination, dialogs, empty/loading/error states, responsiveness and accessibility.
- FR-S8-005.2 Fix confirmed Classes/Issued record-count/table spacing and apply consistent shared components.
- FR-S8-005.3 Target spacing tokens (24–32 px sections, 8–12 px filters, ~16 px count gaps, 12–16 px table padding, etc.).
- FR-S8-005.4 Test 2560×1440 through 390×844 and 80–200% zoom; long/empty/large data.
- FR-S8-005.5 Produce before/after screenshots, defect register, overflow/overlap checks and remaining advisories.

**Acceptance:** layout defects corrected or documented; responsive/accessibility checks pass on affected routes.

## FR-S8-006 — Separate student login portal

- FR-S8-006.1 Staff `/login` retains blue SOC identity; student `/student/login` uses maroon identity and student messaging.
- FR-S8-006.2 Student login fields, visibility toggle, forgot-password, first-time guidance, staff link, responsive/accessible.
- FR-S8-006.3 Server enforces account-type boundaries; no privilege escalation or open redirects; rate limiting/session security preserved.
- FR-S8-006.4 Student portal routes and email links use the student entry point; staff links remain valid.
- FR-S8-006.5 Existing accounts and login history preserved.

**Acceptance:** staff and students authenticate through distinct portals; student cannot access staff functionality; existing accounts work.

## FR-S8-007 — Customizable faculty roles and delegated permissions

- FR-S8-007.1 Admin-only role/permission module: templates, custom roles, individual permissions, multiple assignments, department/resource scopes, effective permissions, history.
- FR-S8-007.2 Faculty creation/editing supports departments, role templates, individual permissions and scopes.
- FR-S8-007.3 Least-privilege templates: Standard Faculty, Badge Approver, Department Chair, Program Coordinator, Account Support, Custom; Administrator protected.
- FR-S8-007.4 Delegated capabilities include proposal review/approve/reject, faculty password reset, monitoring, department reports, plus grouped categories.
- FR-S8-007.5 Deny by default; enforce server-side on routes, APIs, exports, bulk operations and records; no self-escalation, no admin management, no key/secret/audit alteration, no self-approval, no scope bypass.
- FR-S8-007.6 Password-reset delegation respects scope, never targets admins, revokes sessions and audits.
- FR-S8-007.7 Existing accounts receive no automatic elevation; protected roles cannot be deleted.

**Acceptance:** admin can delegate badge approval and scoped faculty reset without admin access; delegated faculty cannot access admin-only functions; positive/negative authorization tests pass.

## FR-S8-008 — Centralized Department Management

- FR-S8-008.1 Dedicated **Departments** module and navigation; remove embedded management from Faculty Management.
- FR-S8-008.2 CRUD with search/filter/sort/pagination, dependency validation, duplicates, audit, archive/restore.
- FR-S8-008.3 Preserve existing fields/IDs; optional code, description, head.
- FR-S8-008.4 Centralized references from faculty, scopes, monitoring, reports.
- FR-S8-008.5 Deletion blocked when referenced; never cascade to accounts/classes/courses/badges/credentials/audit.
- FR-S8-008.6 Preserve existing department names/assignments; no silent duplicate merge.

**Acceptance:** departments managed centrally; renames propagate; existing assignments intact; referenced departments cannot be destructively deleted.

## FR-S8-009 — Badge issuance monitoring and compliance

- FR-S8-009.1 Explicit required-badge mappings by course/grading period/term; approved library badges are not automatically mandatory.
- FR-S8-009.2 School-wide dashboard: monitored/zero-issuance/outstanding classes, unassigned required badges, overdue requirements, zero-issuance faculty, enrolled/issued/not-issued unique students, coverage.
- FR-S8-009.3 Faculty report with full names, department, course/section/period/badge, enrolled/issued/not issued/coverage/status.
- FR-S8-009.4 Individual student drill-down with IDs, names, faculty, course/section/term/period, badge, status/date/reason; searchable/paginated views.
- FR-S8-009.5 Hierarchy school → department → faculty → class → badge → student; direct search.
- FR-S8-009.6 Filters for year/semester/period/department/faculty/course/section/badge/student/status/deadline, scope-aware.
- FR-S8-009.7 Status categories (Issued, No Issuance, Outstanding, Badge Not Assigned, Not Yet Due, Overdue, No Eligible Students, Exempt) with revoked/expired rules documented.
- FR-S8-009.8 Non-issuance reasons with restricted categories and privacy; never public.
- FR-S8-009.9 Coverage and eligibility-aware compliance; never classify noncompliance from zero issuance alone.
- FR-S8-009.10 Configurable deadlines (no hard-coded dates); unconfigured deadlines are not overdue.
- FR-S8-009.11 Authorized manual reminders; automation disabled by default; no duplicate/external emails in tests.
- FR-S8-009.12 CSV/XLSX exports with scope and formula-injection protection; audit exports.
- FR-S8-009.13 Admin dashboard monitoring summary cards and scoped faculty summaries.

**Acceptance:** admin selects term/period/department, identifies zero-issuance faculty, opens class, and sees actual student names/IDs; results match enrollment/assignment/credential records; unauthorized users cannot access reports/exports.

## Owner decisions and assumptions

1. Rich text editor uses a maintained open-source package only.
2. Required badges are opt-in per course/grading period.
3. Eligibility data may be unavailable; compliance must show "unknown" rather than infer failure.
4. Deadlines and non-issuance reasons require explicit institutional configuration.
5. No production deployment/migration/issuance/email without separate approval.
