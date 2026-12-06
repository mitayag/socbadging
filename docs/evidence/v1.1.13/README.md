# v1.1.13 evidence

Sanitized evidence for Task 10 — Automated Faculty password reset.

## Screenshots

- `faculty-reset-dialog-desktop.png` — Administrator Faculty Management Reset Access dialog at desktop width. No password input is present.
- `faculty-reset-dialog-mobile.png` — the same dialog at mobile width, showing complete confirmation text and action buttons.

## Targeted results

- Unit suite: 145 files, 1019 tests passed.
- MariaDB integration: 22 targeted tests passed for automated reset, superseded/concurrent generation handling, temporary SMTP retry without new credentials, delegated authorization, Faculty Support scope, and public staff recovery regression.
- Mailpit: actual SMTP delivery passed for the generated temporary password, registered username, Philippine-time expiry, canonical replacement URL, HTML/text branding, and direct URL fallback.
- Playwright: Task 10 desktop 3/3 and mobile 3/3; Faculty dialog layout regression 4/4.
- Production build: passed.

No live temporary passwords, reset tokens, or reset URLs are stored in this directory.
