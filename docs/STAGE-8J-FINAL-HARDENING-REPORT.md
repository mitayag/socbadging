# STAGE-8J FINAL HARDENING REPORT

**Date:** 2 December 2026
**Status:** RELEASE BLOCKED

## Completed in Stage 8J

- First-time credential login-status remediation retained and retry/ambiguity tests expanded.
- COURSE permission scope added and delegated reset target scoping updated.
- Monitoring dashboard cards added to the Administrator Dashboard with links to filtered reports.
- Shared record-count/table/pagination spacing fixes applied through `DataTable`/`RecordPagination`.
- Controlled dependency remediation:
  - `npm audit fix` applied compatible transitive updates.
  - Next.js updated from 16.4.3 to 16.4.6.
  - Remaining `npm audit --omit=dev`: 3 high findings in Prisma CLI `effect` dependency; forced Prisma major upgrade not applied.
- Final local schema: 31 migrations.
- Route inventory, 8G/8H/8I reports, security/credential/migration/regression reports and plans updated.

## Still blocking

- Production-equivalent 22→31 migration rehearsal and backup/restore evidence.
- Pre/post signed credential payload hash/signature/URL/download comparison on a baseline clone.
- Full 8H route-by-route visual and accessibility evidence.
- Formal axe/WCAG testing, performance benchmarks.
- Privacy Impact Assessment institutional review.
- Monitoring manual reminders.
- Remaining Prisma CLI advisories and owner risk decision.
