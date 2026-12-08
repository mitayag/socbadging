# HF-04 Evidence — Sanitized Validation Summary

All commands were run locally on 2026-12-08 against isolated disposable databases. No
production endpoint, production database, release tag, or production release branch was used.

## Isolated databases

- `badging_hf04_test` — integration tests (migrations applied).
- `badging_hf04_e2e` — Playwright fixture (migrations applied).
- `badging_hf04_mapping` — synthetic legacy mapping rehearsal.
- `badging_hf04_repro` / `badging_hf04_repro_before` — defect reproduction before/after.

The local development database was inspected read-only and was not migrated or modified.

## Root-cause reproduction

`root-cause-before.txt` shows a class `6ETHACKING · ETHICAL HACKING SEM 1ST 2026`
with `course_id = NULL` and the legacy all-active-courses selector returning only
`2292 · 6ADET` and `6IOTSEC · IoT Security`.

`root-cause-after.txt` shows the class associated to the centralized
`6ETHACKING — Ethical Hacking` course and the new scoped eligibility query returning it.

The pre-fix Associated Course control was a standard dropdown, so its defect state is
captured as SQL output rather than a UI screenshot. The historical pre-fix library
surface is visible in `docs/evidence/stage-8j/ui-audit/faculty-library.png`; the
HF-04 screenshots capture the corrected searchable selector.

## Unit tests

```text
npm test
Test Files  155 passed (155)
Tests       1111 passed (1111)
```

Targeted HF-04 subset:

```text
npx vitest run \
  src/components/ui/searchable-combobox.test.tsx \
  src/modules/catalog/services/course-eligibility.test.ts \
  src/modules/catalog/course-mapping.test.ts \
  src/modules/badge-library/services/badge-library-service.test.ts \
  src/modules/catalog/services/course-service.test.ts \
  src/components/classes/class-row-actions.test.tsx \
  src/modules/classes/services/class-service.test.ts
Test Files  7 passed (7)
Tests       42 passed (42)
```

## Integration tests (real MariaDB, isolated DB)

```text
TEST_DATABASE_URL=<badging_hf04_test> \
npx vitest run --config vitest.integration.config.ts \
  src/modules/catalog/services/course-association.integration.test.ts
Test Files  1 passed (1)
Tests       6 passed (6)
```

Prior-hotfix regression:

```text
TEST_DATABASE_URL=<badging_hf04_test> \
npx vitest run --config vitest.integration.config.ts \
  src/modules/classes/services/class-service.integration.test.ts \
  src/modules/classes/services/academic-year.integration.test.ts \
  src/modules/academic-catalog/services/academic-catalog.integration.test.ts \
  src/modules/badge-library/services/badge-lifecycle.integration.test.ts \
  src/modules/badge-library/services/shared-badge-issuance.integration.test.ts
Test Files  5 passed (5)
Tests       43 passed (43)
```

## Playwright (desktop + mobile)

```text
E2E_CONFIRM_DISPOSABLE_DATABASE=true \
E2E_DATABASE_URL=<badging_hf04_e2e> \
TEST_DATABASE_URL=<badging_hf04_test> \
npx playwright test hf04-course-association-search --project=desktop
5 passed

npx playwright test hf04-course-association-search --project=mobile
5 passed

npx playwright test hf01-class-archive-deletion hf02-academic-year-validation hf03-academic-catalog
8 passed

npx playwright test v1.1.11-dialog-layout --project=desktop
9 passed
```

Screenshots: `docs/evidence/hotfixes/HF-04/*.png`.

## Legacy mapping rehearsal

`class-to-course-mapping-before.json` → `class-to-course-mapping-apply.json` →
`class-to-course-mapping-after.json`.

- 4 unique code matches reported.
- 3 applied automatically (`cls-adet`, `cls-eth`, `cls-iot`).
- Deleted class `cls-deleted` preserved (not applied).
- Unique title match `cls-title` reported MEDIUM (not auto-applied).
- Ambiguous `cls-amb` and unmapped `cls-unmapped` preserved for review.
- No Course record merged or deleted; no class deleted.

## Signed credential integrity

`credential-fingerprint-before.txt` and `credential-fingerprint-after.txt` contain the
same count and SHA-256 over `badge_issuances` identifiers, public IDs, statuses, signed
credential JSON and signing key references after the mapping run.

## Static checks and production build

```text
npm run format    -> All matched files use Prettier code style!
npm run lint      -> passed (max-warnings=0)
npm run typecheck -> passed
npm run build     -> production build passed
```

The build used `DATABASE_URL=<badging_hf04_test>` and
`APP_URL=http://127.0.0.1:3100`.

## Supporting evidence files

- `authorization-results.txt` — scope and server-side rejection results.
- `database-migration-decision.txt` — no new migration; opt-in backfill only.
- `class-to-course-mapping-*.json` — machine-readable mapping reports.
- `credential-fingerprint-{before,after}.txt` — signed-credential integrity.

## Production safety

- No deployment executed.
- No release tag created.
- No production database migration or data change executed.
- The feature branch was not merged into the production release branch.
