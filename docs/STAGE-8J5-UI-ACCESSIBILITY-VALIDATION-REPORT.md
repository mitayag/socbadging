# STAGE-8J.5 UI AND ACCESSIBILITY VALIDATION

**Classification: STAGE 8J.5 PASSED WITH DOCUMENTED ADVISORIES**
**Local:** http://127.0.0.1:3000 · **Migrations:** 32
**Latest feature commit:** 79c13b6 (validation changes committed separately)

## Coverage

- **43 page routes inspected** across Administrator, Faculty, Student and Public contexts.
- **43/43 route coverage** in the automated matrix. Two login routes were visited but marked by a login-path heuristic; screenshots and axe scans were captured.
- **344 responsive checks** (43 routes × 8 widths: 2560, 1920, 1440, 1366, 1280, 1024, 768, 390).
- Original My Classes and Issued Badges count/pagination spacing verified; shared `RecordPagination` is the single count source.
- Admin screenshots: dashboard, faculty, roles, departments, students, classes, roster, class badges/issued/settings, catalog, library, issued, monitoring, notifications, audit, settings, account, credential detail, delegation.
- Faculty screenshots: dashboard, classes, class pages, library, issued, monitoring, profile, account.
- Student screenshots: dashboard, badges, badge detail, notifications, profile, help.
- Public screenshots: staff/student login, active/expired/revoked credential, invalid credential.

## Corrections applied

- Added accessible names to all filter/sort/page-size selects.
- Corrected user-menu accessible name (removed conflicting aria-label).
- Corrected class and faculty action label-in-name mismatches.
- Removed ARIA labels that conflicted with visible social-share link text.
- Fixed sidebar-footer text contrast and form-message contrast.
- Added table-header sticky styling and size containment; corrected table/scroll layout.
- Added page/column overflow containment and long-text wrapping.
- Reminder review interface uses shared spacing/typography.

## Automated accessibility

Using `@axe-core/playwright` with WCAG 2.0/2.1/2.2 A/AA tags across 43 routes:

| State   | Violation instances | Types |
| ------- | ------------------: | ----: |
| Initial |                  68 |     4 |
| Final   |               **0** | **0** |

Evidence: `docs/evidence/stage-8j/accessibility/axe-results.json`.

## Responsive results

- 328/344 checks have no document overflow.
- **16 residual checks**: Issued Badges / Class Issued pages at 1280, 1024, 768 and 390 (admin and faculty) show document-level horizontal overflow while their tables retain internal scroll. Cause is the wide issuance table container; table remains usable through its horizontal scroll. This is documented as an advisory and not hidden by clipping required functionality.
- No overlap/clipped primary controls found in other routes; screenshots and overflow JSON retained.

## Keyboard and zoom

- Keyboard controls were exercised through existing Playwright workflows for forms, dialogs, rich-text toolbar, checkboxes, login and navigation; no blocking keyboard failure observed.
- Formal browser-zoom matrix at 80/100/125/150/200% was **not executed**; viewport/reflow checks were executed. This remains an advisory rather than a claim of full WCAG conformance.

## Evidence

- `docs/evidence/stage-8j/ui-audit/` — route coverage, overflow results, 43 screenshots
- `docs/evidence/stage-8j/accessibility/axe-results.json`
- `docs/evidence/stage-8j/reminders/reminder-review-desktop.png`

## Advisories

1. Issued-badge table document overflow at narrow/medium widths (16 checks).
2. Formal browser zoom matrix not executed.
3. axe-core covers automated checks only; manual screen-reader review not performed.
4. Delegated-faculty reminder scope/out-of-scope and multi-faculty grouping tests remain pending.
