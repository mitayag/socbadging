# STAGE-8 UI ROUTE INVENTORY

Baseline: v1.0.0. Roles: A=Administrator, F=Faculty, S=Student, P=Public. Baseline screenshots are in `docs/evidence/stage-8-baseline/`.

| Route                                   | Roles          | Purpose                          | Stage 8 impact                                                   | Baseline screenshot              |
| --------------------------------------- | -------------- | -------------------------------- | ---------------------------------------------------------------- | -------------------------------- |
| `/`                                     | P              | Landing redirect                 | UI audit                                                         | —                                |
| `/login`                                | P              | Staff/student login              | FR-S8-006 split; staff styling retained                          | administrator/login              |
| `/dashboard`                            | A,F            | Role dashboard                   | FR-S8-009 summary cards; UI audit                                | administrator/dashboard          |
| `/dashboard/activity`                   | A,F            | Activity detail                  | UI audit                                                         | —                                |
| `/faculty`                              | A              | Faculty management               | FR-S8-007 role assignment; FR-S8-008 remove embedded departments | administrator/faculty-management |
| `/students`                             | A              | Student accounts                 | FR-S8-004 notifications/resets                                   | administrator/student-management |
| `/classes`                              | A,F            | Classes list                     | FR-S8-005 spacing fix                                            | administrator/classes-list       |
| `/classes/[classId]/students`           | A,F            | Roster/import                    | FR-S8-004 enrollment notifications                               | faculty/class-roster             |
| `/classes/[classId]/badges`             | A,F            | Class badges/shared assignment   | FR-S8-002/003 rich text/revision                                 | faculty/class-badges             |
| `/classes/[classId]/issued`             | A,F            | Direct/batch issuance            | FR-S8-001 multi-select; FR-S8-005 spacing fix                    | faculty/class-issued             |
| `/classes/[classId]/settings`           | A,F            | Class settings/mapping           | UI audit                                                         | —                                |
| `/catalog`                              | A              | Course catalog                   | FR-S8-009 required mappings                                      | administrator/course-catalog     |
| `/library`                              | A,F            | Badge library/proposals          | FR-S8-002/003; UI audit                                          | administrator/badge-library      |
| `/library/[definitionId]`               | A,F            | Badge detail/versions/usage      | FR-S8-002/003; version adoption                                  | administrator/badge-detail       |
| `/issued`                               | A,F            | Issued credentials               | FR-S8-005 spacing fix                                            | administrator/issued-credentials |
| `/issued/[issuanceId]`                  | A,F            | Credential detail/revoke/replace | Regression; FR-S8-009 status                                     | administrator/credential-detail  |
| `/issuance-batches/[batchId]`           | A,F            | Batch result                     | Regression                                                       | —                                |
| `/notifications`                        | A              | Notification management          | FR-S8-004 new types                                              | —                                |
| `/notifications/[deliveryId]`           | A              | Delivery detail/retry            | FR-S8-004                                                        | —                                |
| `/audit-logs`                           | A              | Audit logs                       | FR-S8-007/008/009 audit actions                                  | —                                |
| `/settings`                             | A              | Issuer/signing settings          | UI audit                                                         | —                                |
| `/account`                              | A,F,S          | Account settings                 | FR-S8-006 redirects                                              | —                                |
| `/profile`                              | A,F            | Profile                          | UI audit                                                         | —                                |
| `/student`                              | S              | Student overview                 | FR-S8-006 maroon branding; FR-S8-004 access                      | student/dashboard                |
| `/student/badges`                       | S              | Badge wallet                     | FR-S8-002 rich text; UI audit                                    | student/badges                   |
| `/student/badges/[issuanceId]`          | S              | Badge detail/download/share      | FR-S8-002 rendering                                              | —                                |
| `/student/notifications`                | S              | Notifications                    | FR-S8-004 new types                                              | —                                |
| `/student/profile`                      | S              | Profile                          | FR-S8-006 branding                                               | —                                |
| `/student/help`                         | S              | Help                             | FR-S8-006 branding                                               | —                                |
| `/student/change-password`              | S              | Password change                  | First-login forced change                                        | —                                |
| `/student/activate/[token]`             | P              | Activation                       | FR-S8-004 first-time credentials                                 | —                                |
| `/student/recover`                      | P              | Recovery request                 | FR-S8-006 student links                                          | —                                |
| `/student/recover/[token]`              | P              | Reset form                       | FR-S8-006                                                        | —                                |
| `/credentials/[publicId]`               | P              | Public verification              | FR-S8-002 rendering; regression                                  | verification/verify-active       |
| **New:** `/student/login`               | P              | Student maroon portal            | FR-S8-006                                                        | —                                |
| **New:** `/departments`                 | A              | Department management            | FR-S8-008                                                        | —                                |
| **New:** `/roles-permissions`           | A              | Roles & permissions              | FR-S8-007                                                        | —                                |
| **New:** `/monitoring` (+ drill-downs)  | A,F(delegated) | Issuance monitoring              | FR-S8-009                                                        | —                                |
| **New:** `/faculty/activate/[token]`    | P              | Faculty activation               | FR-S8-010                                                        | —                                |
| **New:** `/faculty/[userId]/suspension` | A,F(delegated) | Suspension/reactivation/history  | FR-S8-010                                                        | —                                |

## API routes (27 existing)

Auth (`/api/auth/login`, `/logout`), health, issuers/keys, status lists, credentials (page/JSON/download/image/pdf/qr), media, roster import (inspect/preview/templates/errors), issued exports/credential, batch inspect/preview/templates/report, Brevo webhook. Stage 8 adds monitoring/report/export endpoints and enrollment-notification handling; all remain server-authorized.

## Navigation changes

- Add **Departments** (Admin).
- Add **Roles & Permissions** (Admin).
- Add **Badge Issuance Monitoring** (Admin; delegated faculty by scope).
- Add student portal link on staff login; add staff link on student login.
- Remove embedded department management from Faculty Management after 8B.
