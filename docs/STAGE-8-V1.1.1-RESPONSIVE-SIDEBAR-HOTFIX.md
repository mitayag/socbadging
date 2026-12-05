# STAGE 8 — v1.1.1 RESPONSIVE SIDEBAR HOTFIX

**Date:** 5 December 2026
**Release:** HAU SOC Badging System v1.1.1
**Production:** https://socbadging.hausoc.org
**Deployed commit:** `aca9b7b90442545850073d68d5984e75a5b4e661`
**Migrations:** **39 (unchanged; no schema change)**
**Classification:** **PRODUCTION ACCEPTED WITH ADVISORIES — v1.1.1**

## 1. Confirmed root cause

The sidebar navigation was not sized by its content. `.primary-nav` was a CSS grid
placed in the full-height flex sidebar with `flex: 1`, so it received all spare
sidebar height. Because the grid kept the default `align-content: stretch`, that
spare height was distributed across the auto-sized navigation rows. The result:

- Faculty menu (7 items) stretched each row to ~**87px**.
- Student menu (5 items) stretched each row to ~**124px**.
- Mobile drawer rows stretched to ~**116px**.
- Admin menu (15 items) overflowed instead and stayed at ~**48px**, still above
  the intended 40–44px.

The 48px `min-height`, 7px gaps, 20px icons, 0.91rem labels and 28px brand
padding amplified the spacing. The full-height sticky sidebar was also weakened
by `html/body { overflow-x: hidden }`, and the main column lacked flex height
constraints.

## 2. Files modified

- `src/app/globals.css` — navigation, sidebar, responsive shell, overflow guards.
- `src/components/layout/mobile-navigation.tsx` — accessible drawer (dialog
  semantics, focus trap, Escape/backdrop close, close control, body scroll lock).
- `src/components/layout/sidebar-content.tsx` — 18px navigation icons.
- `docs/evidence/stage-8j/v1.1.1-sidebar/` — before/after/production screenshots
  and metrics.
- `docs/STAGE-8-V1.1.1-RESPONSIVE-SIDEBAR-HOTFIX.md` — this report.
- `docs/STAGE-8J-RELEASE-GATE-CHECKLIST.md`, `docs/operations/production-runbook.md`
  — release/deployment notes.

## 3. Navigation dimensions before → after

| Measurement              | Before                 | After                                    |
| ------------------------ | ---------------------- | ---------------------------------------- |
| Faculty row height       | 87px                   | **42px**                                 |
| Student row height       | 124px                  | **42px**                                 |
| Admin row height         | 48–49px                | **42px**                                 |
| Mobile drawer row height | 116px                  | **42px**                                 |
| Menu gap                 | 7px                    | **5px**                                  |
| Minimum row height       | 48px                   | **42px**                                 |
| Icon size                | 20px                   | **18px**                                 |
| Label size               | 0.91rem                | **0.84rem (≈13.4px)**                    |
| Icon/text gap            | 13px                   | **10px**                                 |
| Desktop sidebar          | 252px (fixed)          | **252px; 236px at 1025–1200px**          |
| Drawer breakpoint        | 820px                  | **1024px**                               |
| Brand padding bottom     | 28px                   | **16px**                                 |
| Sidebar padding          | 30/18/24px             | **18/14/16px**                           |
| Sidebar/footer           | 100vh, sticky weakened | **100dvh sticky, footer bottom-aligned** |

`align-content: start` and `grid-auto-rows: min-content` now keep rows compact
and top-aligned; the nav area scrolls independently when the menu is taller than
the sidebar.

## 4. Responsive results

All widths reported **zero document-level horizontal overflow**:

| Viewport    | Shell behaviour                                        |
| ----------- | ------------------------------------------------------ |
| 1920 × 1080 | 252px full-height sidebar, 42px rows, footer at bottom |
| 1440 × 900  | 252px full-height sidebar, 42px rows, footer at bottom |
| 1280 × 800  | 252px full-height sidebar, 42px rows, footer at bottom |
| 1024 × 768  | Accessible drawer, full-height, 42px rows              |
| 768 × 1024  | Accessible drawer, full-height, 42px rows              |
| 390 × 844   | Accessible drawer, full-height, 42px rows              |
| 320 × 568   | Accessible drawer, full-height, 42px rows              |

Long-page check at 1440: after scrolling to the bottom of `/faculty`, the sidebar
remained at `top: 0` with `height: 900px` (viewport height) and the footer stayed
within the viewport.

## 5–7. Screenshots

- Desktop: `docs/evidence/stage-8j/v1.1.1-sidebar/after/admin-dashboard-1920x1080.png`,
  `admin-dashboard-1440x900.png`, `admin-dashboard-1280x800.png`,
  `faculty-dashboard-1440.png`, `student-portal-1440.png`.
- Tablet: `admin-dashboard-1024x768.png`, `admin-dashboard-768x1024.png`,
  `admin-dashboard-768-nav-open.png`.
- Mobile: `admin-dashboard-390x844.png`, `admin-dashboard-390-nav-open.png`,
  `admin-dashboard-320x568.png`, `student-portal-390-nav-open.png`.
- Before: `docs/evidence/stage-8j/v1.1.1-sidebar/before/` (faculty 87px rows,
  student 124px rows).
- Production: `docs/evidence/stage-8j/v1.1.1-sidebar/production/` (Admin at all
  widths plus the maroon Student login).

## 8. Targeted validation

- **Local Playwright matrix:** 141/141 assertions PASS (Admin, Faculty, Student;
  1920, 1440, 1280, 1024, 768, 390, 320; overflow, sidebar height, row height,
  footer placement, active state, drawer dialog semantics, long-page sticky).
- **Production Playwright matrix:** 32/32 assertions PASS against the deployed
  Admin interface, including the drawer at ≤1024px.
- **Targeted unit tests:** 9/9 layout tests PASS.
- Formatting, ESLint and TypeScript: PASS.

## 9. Production build

`npm run build`: PASS (Next.js production build completed; all staff and student
routes compiled).

## 10. GitHub commit and CI

- Commit: `aca9b7b` (`fix(ui): compact responsive navigation sidebar`).
- CI: **PASS**.
- Tag: `v1.1.1`.
- Release: https://github.com/mitayag/socbadging/releases/tag/v1.1.1

## 11. Production deployment

- Built `hau-soc-badging-web:v1.1.1-aca9b7b` as `linux/amd64`; Trivy scan
  unchanged at 1 Critical / 16 High (no new findings).
- Recreated **only the web container**. Database, signer, notification worker,
  mailpit and backup agent were not restarted.
- Health: `readiness: ready`; database, signer, worker heartbeat and backup agent
  all ready.
- Migration count remains **39**.
- Pre-deployment recovery point:
  `backup-2026-12-05T06-09-29-239Z-822adf66.enc`
  (SHA-256 `e4fb90411c41d982256fe70de519e5acd1c889f0c047d414e4e8efb8adb0d700`, verified).
- Existing records: password-hash fingerprint unchanged; the four pre-existing
  credentials (3 ACTIVE, 1 REVOKED) are byte-for-byte unchanged against the
  v1.1.0 backup and all verify cryptographically. New totals reflect legitimate
  production activity (one new student and one new issuance), not data loss.
- Production screenshots: `docs/evidence/stage-8j/v1.1.1-sidebar/production/`.

## 12. Remaining advisories

- Off-site backup destination remains unconfigured (`offsite: not_configured`);
  automatic backup scheduling remains disabled pending approved destination,
  retention and passphrase escrow.
- Container advisories remain as accepted in v1.1.0 (1 Critical / 16 High
  Debian base-image findings; no new AMD64 findings).
- Authenticated production Faculty/Student screenshots require the institutional
  test-account credentials, which were not supplied. The Admin production
  screenshots and local Faculty/Student screenshots cover the same shared shell.
