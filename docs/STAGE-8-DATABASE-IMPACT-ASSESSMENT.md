# STAGE-8 DATABASE IMPACT ASSESSMENT

**Baseline:** 22 migrations; Prisma 7 / MariaDB 11.8. All Stage 8 changes are additive.

## 1. Existing entities reused

| Entity                                 | Relevant fields/relations                                     | Stage 8 use                                          |
| -------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| `Department`                           | id, name, normalizedName, status, timestamps                  | Central module; add code/description/head/archivedAt |
| `FacultyProfile`                       | userId, employeeId, departmentId, title                       | Department assignment and scopes                     |
| `User`                                 | role, status, lastLoginAt, mustChangePassword, sessionVersion | Delegation, first-login tracking                     |
| `StudentAccount`                       | userId, studentId, activatedAt                                | First-time credential decisions                      |
| `Class`, `ClassStudent`                | owner, courseId, enrollments                                  | Enrollment/removal notifications, monitoring         |
| `Course`                               | code/title/programs/status                                    | Required-badge mapping, monitoring                   |
| `BadgeDefinition`/`Version`            | status, course, immutable fields, reviews                     | Rich text, deletion, revision, assignment            |
| `BadgeTemplate`/`ClassBadgeAssignment` | class materialization, assigned version                       | Version adoption, monitoring                         |
| `BadgeIssuance`                        | immutable snapshots, signatures, status                       | Credential integrity; monitoring                     |
| `NotificationDelivery`                 | issuanceId, type, status, attempts                            | Extend for enrollment/removal/reminders              |
| `AuditLog`                             | actor/action/entity/context                                   | New sensitive actions                                |

## 2. Proposed additive changes

### 2.1 Department Management (8B)

- `departments.code VARCHAR(50) NULL` (unique when present)
- `departments.description TEXT NULL`
- `departments.head_user_id VARCHAR(191) NULL` (FK user, `ON DELETE SET NULL`)
- `departments.archived_at DATETIME(3) NULL`
- Indexes: `(status, name)`, `(code)`.
- No existing rows rewritten; code/description/head optional.

### 2.2 Roles and permissions (8C)

- `faculty_roles` (id, name, slug unique, description, is_system, is_protected, timestamps)
- `faculty_role_permissions` (id, role_id, permission varchar, unique role+permission)
- `faculty_role_assignments` (id, user_id, role_id, scope enum OWN/DEPARTMENT/SCHOOL, department_id nullable, timestamps, unique user+role+department)
- Seed protected `Administrator` (not assignable), `Standard Faculty`, and least-privilege templates.
- Existing faculty receive Standard Faculty only; no automatic elevation.

### 2.3 Badge lifecycle and rich text (8D)

- `badge_definition_versions.description_html TEXT NULL`, `competencies_html TEXT NULL`, `criteria_html TEXT NULL`
- `badge_templates.description_html TEXT NULL`, `competencies_html TEXT NULL`, `criteria_html TEXT NULL`
- Optional `content_format VARCHAR(16) NULL` (legacy/plain/html) for explicit compatibility.
- Existing `description`/`criteria` remain the plain-text credential projection.
- Draft deletion uses existing rows/audit; no new table required.
- Version adoption: reuse `ClassBadgeAssignment`/`BadgeTemplate`; add `previous_version_id`? Prefer archival of the old materialized template and creation of a new one, preserving history.

### 2.4 Student authentication and notifications (8F)

- `users.first_login_at DATETIME(3) NULL` (set on first successful student authentication; `last_login_at` already exists).
- `notification_deliveries.issuance_id` becomes **nullable**; add `student_id`, `class_id`, `dedupe_key` (unique), `context_json`.
- Extend `NotificationType`: `ENROLLMENT_WELCOME`, `ENROLLMENT_REMOVED`, `ISSUANCE_REMINDER`.
- Existing badge notification rows unchanged; new unique index on `dedupe_key` is null-tolerant.
- Activation continues to use `student_tokens`; no new token table.

### 2.5 Badge issuance monitoring (8G)

- `course_badge_requirements` (id, course_id, badge_definition_id, grading_period, academic_year, term, required, created_by, timestamps, unique course+badge+period+year+term)
- `issuance_deadlines` (id, course_id nullable, badge_definition_id nullable, grading_period, academic_year, term, due_at, created_by, timestamps)
- `non_issuance_reasons` (id, class_id, student_id, badge_definition_id, grading_period, reason enum, note nullable, recorded_by, timestamps, unique class+student+badge+period)
- Indexes for filters: course/year/term/period/status; class/student; deadlines.

## 3. Migration order and compatibility

1. 8B departments.
2. 8C roles/permissions (department FK).
3. 8D badge HTML columns.
4. 8F first-login + notification extension.
5. 8G monitoring mappings/deadlines/reasons.

Each migration is additive and independently reversible at the application layer (old code ignores new columns/tables). No `DROP`, no destructive rename, no credential rewrite.

## 4. Credential integrity safeguards

- `badge_issuances` and `signed_credential_json` are never updated by Stage 8 migrations.
- Rich text uses new columns; legacy plain text remains the credential content.
- Snapshot hashes and signatures are compared before/after migration for representative credentials.
- Public IDs and status allocations unchanged.

## 5. Migration validation plan

- Apply to disposable MariaDB 11.8 with a production-like snapshot.
- Verify migration idempotency, FK integrity, row counts and credential hash equality.
- Run integration tests and the full regression suite.
- Test application rollback with the additive schema left in place.
