# STAGE-8I INTEGRATED VALIDATION REPORT

**Status:** Partial. Mandatory production-equivalent migration rehearsal and credential-integrity comparison remain incomplete.

## Automated tests (latest)

| Gate                         | Result                    |
| ---------------------------- | ------------------------- |
| Unit                         | 932 passed / 127 files    |
| Integration                  | 184 passed / 30 files     |
| E2E rich text/draft          | 4 passed (desktop+mobile) |
| E2E student login/boundaries | 4 passed                  |
| E2E roles desktop            | 3 passed                  |
| E2E direct issuance desktop  | 1 passed                  |
| E2E monitoring               | 2 passed                  |
| Format/lint/typecheck/build  | PASS                      |
| Local runtime health         | ready; 31 migrations      |

## Migration validation

- Local and isolated test/E2E databases apply all 31 migrations successfully.
- **Completed in 8J.1:** isolated v1.0.0 baseline (22), populated synthetic data, backup/restore, 22→31 migration, preservation comparison and rollback/coordinated restore. See `STAGE-8J1-MIGRATION-REHEARSAL-REPORT.md`.

## Credential integrity

- Existing issuance, verification, revocation and public credential regression suites pass.
- **Completed in 8J.2:** 3 genuine baseline credentials compared before/after; hashes unchanged, signatures valid, public URLs/downloads/artwork/revocation/expiration preserved. See `STAGE-8J2-CREDENTIAL-INTEGRITY-REPORT.md`.

## Security / privacy / performance / accessibility

- Security controls for RBAC, rich text, activation, webhooks, exports and authorization are covered by tests.
- `npm audit --omit=dev`: 3 high advisories remain in Prisma CLI `effect`; critical/moderate findings remediated, Next.js updated to 16.4.6. No forced major upgrade applied.
- Privacy Impact Assessment not updated for monitoring/export/authentication history.
- Accessibility automated audit executed in 8J.5 (axe final 0); formal zoom/screen-reader and performance benchmarks remain outstanding.
