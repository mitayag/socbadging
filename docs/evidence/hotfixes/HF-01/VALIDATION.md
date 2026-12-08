# HF-01 Evidence — Sanitized Validation Summary

All commands were run locally on 2026-12-08 against isolated disposable databases. No
production endpoint, release tag, or production database was used.

## Isolated database rehearsal

- Created `badging_hf01_test` and `badging_hf01_e2e` in the local disposable MariaDB
  container.
- `prisma migrate deploy` applied all 41 migrations, including
  `20261208120000_hf01_class_soft_delete`, successfully to both databases.

## Unit tests

```text
npm test
Test Files  148 passed (148)
Tests       1033 passed (1033)
```

## Integration tests (real MariaDB, isolated DB)

```text
vitest run --config vitest.integration.config.ts \
  src/modules/classes/services/class-service.integration.test.ts
Test Files  1 passed (1)
Tests       8 passed (8)
```

Covered: active-only listing, archived listing, ACTIVE/REVOKED/EXPIRED issuance deletion
blocking, soft delete with preservation of enrollments/accounts/course/badge, restore,
unauthorized delete/restore (other faculty and Administrator), and concurrent issuance
serialization.

```text
vitest run --config vitest.integration.config.ts \
  dashboard-service.integration.test.ts \
  monitoring-service.integration.test.ts \
  signed-issuance-service.integration.test.ts \
  batch-commit-service.integration.test.ts
Test Files  4 passed (4)
Tests       31 passed (31)
```

## Playwright (desktop + mobile)

```text
E2E_CONFIRM_DISPOSABLE_DATABASE=true \
E2E_DATABASE_URL=<isolated e2e database> \
npx playwright test hf01-class-archive-deletion
Running 2 tests using 1 worker
✓ [desktop] HF-01 class archive, restore and deletion
✓ [mobile]  HF-01 class archive, restore and deletion
2 passed
```

Flow: active-only My Classes, create class, archive with viewport-safe dialog, archived-only
listing with issuance count, restore, delete eligible class, blocked delete for a class with
issuance history (disabled button with "Archive the class instead" tooltip), and no horizontal
overflow.

Screenshots: `docs/evidence/hotfixes/HF-01/*.png`.

## Static checks and build

```text
npm run format   -> All matched files use Prettier code style!
npm run lint     -> passed (max-warnings=0)
npm run typecheck-> passed
npm run build    -> production build passed
```

## Production safety

- No deployment executed.
- No release tag created.
- No production database migration or data change executed.
- The feature branch was not merged into the production release branch.
