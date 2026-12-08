# HF-03 Evidence — Sanitized Validation Summary

All commands were run locally on 2026-12-08 against isolated disposable databases. No
production endpoint, production database, release tag, or production release branch was used.

## Isolated database and migration rehearsal

- Created `badging_hf03_test` and `badging_hf03_e2e` in the local disposable MariaDB container.
- `prisma migrate deploy` applied all migrations, including the preserved HF-01 migration and
  the additive HF-03 migration `20261208130000_hf03_academic_catalog`.
- Migration seed created SEMESTRAL and TRIMESTRAL calendars, their term definitions, the
  observed `2026-2027` academic year, and all year/term periods. No current period was set.
- A separate pre-HF-03 database was populated with ten legacy class rows, then the HF-03
  migration was applied directly. Unambiguous labels were mapped; ambiguous labels remained
  null with original text preserved. See `legacy-mapping-matrix.md`.

## Unit tests

```text
npm test
Test Files  152 passed (152)
Tests       1090 passed (1090)
```

Targeted HF-03/HF-02/HF-01 subset: **7 files / 76 tests passed**.

## Integration tests (real MariaDB, isolated DB)

```text
TEST_DATABASE_URL=<isolated hf-03 test database> \
npx vitest run --config vitest.integration.config.ts \
  src/modules/academic-catalog/services/academic-catalog.integration.test.ts \
  src/modules/classes/services/academic-year.integration.test.ts \
  src/modules/classes/services/class-service.integration.test.ts \
  src/modules/badge-library/services/badge-lifecycle.integration.test.ts \
  src/modules/badge-library/services/shared-badge-issuance.integration.test.ts
Test Files  5 passed (5)
Tests       43 passed (43)
```

Coverage: Administrator-only catalog mutations, duplicate-year prevention, period creation,
calendar-term compatibility, independent current periods with atomic replacement, historical
period preservation, explicit legacy resolution, destructive-change blocking, and HF-01
archive/restore/delete regression.

The pre-existing `enrollment-notification.integration.test.ts` failure was reproduced
identically against the HF-02 baseline (`91e15ed`) in a separate disposable database. It is
not caused by HF-03; class creation and period resolution in that suite succeed.

## Playwright (desktop + mobile)

```text
E2E_CONFIRM_DISPOSABLE_DATABASE=true \
E2E_DATABASE_URL=<isolated hf-03 e2e database> \
TEST_DATABASE_URL=<isolated hf-03 test database> \
npx playwright test \
  hf01-class-archive-deletion \
  hf02-academic-year-validation \
  hf03-academic-catalog
Running 8 tests using 1 worker
8 passed
```

Coverage: HF-01 archive/delete regression, HF-02 period preservation, Administrator academic
year creation, automatic ending-year preview, six generated periods, independent SEMESTRAL and
TRIMESTRAL current periods, optional Summer availability, additional term creation, and
Faculty-only calendar-compatible term selection. Both desktop and iPhone 13 mobile projects
passed.

```text
npx playwright test v1.1.11-dialog-layout --project=desktop
9 passed
```

The class edit/status dialog layout, shared confirmation dialog, focus handling and mobile
dialog constraints remain intact.

Screenshots: `docs/evidence/hotfixes/HF-03/*.png`.

## Static checks and production build

```text
npm run format    -> All matched files use Prettier code style!
npm run lint      -> passed (max-warnings=0)
npm run typecheck -> passed
npm run build     -> production build passed
```

The production build used the isolated HF-03 test database URL and `APP_URL=http://127.0.0.1:3100`.

## Credential and historical integrity

The HF-03 migration is additive. It does not rewrite class IDs, student/faculty/account IDs,
enrollments, badge definitions/versions/proposals, issued credentials, credential identifiers,
verification URLs, signatures or signing keys. No credential payload was regenerated or
re-signed.

## Production safety

- No deployment executed.
- No release tag created.
- No production database migration or data change executed.
- The feature branch was not merged into the production release branch.
