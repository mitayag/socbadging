# STAGE-8 UI SCREENSHOT INVENTORY

Screenshots use synthetic data. Baseline captures are v1.0.0; 8C.1 captures are from the isolated Stage 8 local E2E environment.

## Baseline (v1.0.0) — `docs/evidence/stage-8-baseline/`

Administrator dashboard, faculty management, student management, classes, course catalog, badge library, badge detail, issued credentials, credential detail, login; faculty roster, class badges, class issued; student dashboard/wallet; public verification.

## Stage 8B — Department Management

Captured by `e2e/stage8-departments.spec.ts` (desktop/mobile) during execution; no persistent image files were retained for 8B.

## Stage 8C/8C.1 — `docs/evidence/stage-8/8c/`

| File                             | View                                | Purpose                                 |
| -------------------------------- | ----------------------------------- | --------------------------------------- |
| `roles-permissions-desktop.png`  | Admin Roles & Permissions (desktop) | Role directory, search, assignments     |
| `roles-permissions-mobile.png`   | Admin Roles & Permissions (mobile)  | Responsive role/assignment view         |
| `faculty-delegation-desktop.png` | Faculty delegation page (desktop)   | Effective permissions and scope editing |
| `faculty-delegation-mobile.png`  | Faculty delegation page (mobile)    | Responsive delegation view              |
| `faculty-support-desktop.png`    | Faculty Support (desktop)           | Delegated password reset scope          |
| `faculty-support-mobile.png`     | Faculty Support (mobile)            | Responsive support view                 |

## Stage 8D — `docs/evidence/stage-8/8d/`

| File                           | View                                | Purpose                                       |
| ------------------------------ | ----------------------------------- | --------------------------------------------- |
| `rich-text-detail-desktop.png` | Badge detail with formatted version | Rich headings/lists after approval            |
| `rich-text-detail-mobile.png`  | Badge detail (mobile)               | Responsive rich-text rendering and draft flow |

## Stage 8E — `docs/evidence/stage-8/8e/`

| File                          | View                            | Purpose                                    |
| ----------------------------- | ------------------------------- | ------------------------------------------ |
| `direct-issuance-desktop.png` | Direct Badge Issuance (desktop) | Badge selector, search, selection controls |
| `direct-issuance-mobile.png`  | Direct Badge Issuance (mobile)  | Responsive multi-student workflow          |

## Stage 8F — `docs/evidence/stage-8/8f/`

| File                        | View                    | Purpose                           |
| --------------------------- | ----------------------- | --------------------------------- |
| `student-login-desktop.png` | Student login (desktop) | Maroon student identity and links |
| `student-login-mobile.png`  | Student login (mobile)  | Responsive student portal entry   |

Enrollment/removal notifications are email/queue features without a new screen; no screenshot required.

## Stage 8G — `docs/evidence/stage-8/8g/`

| File                     | View                      | Purpose                                       |
| ------------------------ | ------------------------- | --------------------------------------------- |
| `monitoring-desktop.png` | Badge Issuance Monitoring | Cards, filters, required-badge table, exports |
| `monitoring-mobile.png`  | Monitoring (mobile)       | Responsive monitoring layout                  |

## Stage 8J.4 — `docs/evidence/stage-8j/reminders/`

| File                          | View                         | Purpose                                         |
| ----------------------------- | ---------------------------- | ----------------------------------------------- |
| `reminder-review-desktop.png` | Manual reminder confirmation | Selected faculty, grouped requirements, preview |

## Stage 8J.5 — `docs/evidence/stage-8j/ui-audit/`

43 final route screenshots for admin, faculty, student and public contexts; route coverage and overflow JSON in the same directory.

## Stage 8J.5A — `docs/evidence/stage-8j/faculty-lifecycle/`

Faculty Management status columns, welcome activation email (Mailpit), access/history, suspended state, suspended login denial.

## Stage 8J.6 — `docs/evidence/stage-8j/backup/`

Backup history, verified backup, isolated restore drill, signing-key backup, imported-backup verification and decrypted archive manifest.

## Pending

8H route-by-route screenshots, direct issuance, student portal, monitoring and full responsive/zoom audit remain to be captured when those work packages are implemented.
