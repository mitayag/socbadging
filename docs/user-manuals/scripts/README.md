# Screenshot capture scripts

These Playwright scripts reproduced the documentation captures against the isolated v1.2.4 documentation deployment. They are provenance, not part of the normal manual build.

Set these environment variables before running:

```bash
export DOCS_BASE_URL="http://127.0.0.1:3000"
export DOCS_MAILPIT_URL="http://127.0.0.1:8025"
export DOCS_ADMIN_PASSWORD="..."
export DOCS_FACULTY_PASSWORD="..."
export DOCS_STUDENT_PASSWORD="..."
export DOCS_STAFF_PASSWORD="..."
```

The scripts write local progress/identifier state to `.state/`, which is intentionally gitignored and excluded from the documentation package. No production credentials or tokens belong here. All demo identities are synthetic.

Order: `01-admin-setup.mjs` → `02-faculty-activate.mjs` → `03-faculty-class.mjs` → `04-faculty-roster.mjs` → `05-faculty-badge.mjs` → `06-faculty-proposal.mjs` → `07-admin-approve.mjs` → `08-faculty-issue.mjs` → `09-faculty-revoke.mjs` → `10-student-invite-activate.mjs` → `11-student-wallet.mjs` → `12-admin-monitoring.mjs` → `13-faculty-monitoring.mjs` → `14-extra-screens.mjs` → `15-faculty-batch.mjs`.
