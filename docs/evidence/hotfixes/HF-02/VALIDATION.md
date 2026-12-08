# HF-02 Evidence — Sanitized Validation Summary

All commands were run locally on 2026-12-08 against isolated disposable databases. No
production endpoint, production database, release tag, or production release branch was used.

## Isolated database rehearsal

- `badging_hf02_test` and `badging_hf02_e2e` were created in the local disposable MariaDB
  container.
- `prisma migrate deploy` applied all migrations, including the preserved
  `20261208120000_hf01_class_soft_delete`, successfully to both databases.
- No additional HF-02 migration was required.

## Root-cause reproduction

See `root-cause-reproduction.txt`.

Before correction, the Edit Class dialog rendered `pattern="\\d{4}-\\d{4}"`. The resulting
regular expression required literal backslashes, so `2026-2027` produced
`validity.patternMismatch = true` and the browser message
"Please match the requested format."

## Targeted unit tests

```text
npx vitest run \
  src/modules/classes/academic-year.test.ts \
  src/components/classes/academic-year-field.test.tsx \
  src/components/classes/class-row-actions.test.tsx \
  src/modules/classes/services/class-service.test.ts \
  src/modules/classes/services/class-service.lifecycle.test.ts
Test Files  5 passed (5)
Tests       47 passed (47)
```

Coverage includes year-shape acceptance/rejection, separator and whitespace normalization,
rendered Edit dialog pattern regression, client validation messaging, server-side bypass
rejection, and HF-01 lifecycle/authorization regression.

## Targeted integration tests (real MariaDB, isolated DB)

```text
TEST_DATABASE_URL=<isolated hf-02 test database> \
npx vitest run --config vitest.integration.config.ts \
  src/modules/classes/services/academic-year.integration.test.ts \
  src/modules/classes/services/class-service.integration.test.ts
Test Files  2 passed (2)
Tests       24 passed (24)
```

Coverage includes create/edit persistence of normalized years, unrelated-field edits,
server-side rejection with no record change, identifier/owner/term preservation, graduate
trimester terms, soft-deleted edit rejection, and the full HF-01 archive/restore/delete,
issuance-blocking, concurrency and authorization suite.

## Playwright (desktop + mobile)

```text
E2E_CONFIRM_DISPOSABLE_DATABASE=true \
E2E_DATABASE_URL=<isolated hf-02 e2e database> \
TEST_DATABASE_URL=<isolated hf-02 test database> \
npx playwright test hf02-academic-year-validation
Running 2 tests using 1 worker
✓ [desktop] HF-02 academic year validation
✓ [mobile]  HF-02 academic year validation
2 passed
```

Flow: create with `2026-2027`, inspect the actual rendered input's `pattern`, `value`,
`validity.patternMismatch` and `checkValidity()`, save the existing valid year, edit
unrelated class information, reject `2026-2028` with the shared message without submitting,
normalize an en dash value to `2026-2027`, save, verify no horizontal overflow, check the
dialog fits desktop and mobile viewports, then archive and delete the synthetic class.

Screenshots: `docs/evidence/hotfixes/HF-02/*.png`.

## Static checks and build

```text
npm run format    -> All matched files use Prettier code style!
npm run lint      -> passed (max-warnings=0)
npm run typecheck -> passed
npm run build     -> production build passed
```

The production build used the isolated HF-02 test database URL and `APP_URL=http://127.0.0.1:3100`.

## Production safety

- No deployment executed.
- No release tag created.
- No production database migration or data change executed.
- The feature branch was not merged into the production release branch.
