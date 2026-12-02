# STAGE-8 TEST PLAN

## 1. Baseline (actual, v1.0.0)

| Gate                                      | Result                 |
| ----------------------------------------- | ---------------------- |
| Format / lint / typecheck                 | PASS                   |
| Unit                                      | 921 passed / 124 files |
| Integration (MariaDB 11.8, 22 migrations) | 159 passed / 23 files  |
| Production build                          | PASS                   |

## 2. Test layers and commands

```sh
npm run format
npm run lint
npm run typecheck
npm test
TEST_DATABASE_URL="mysql://.../badging_stage8_test" npx vitest run --config vitest.integration.config.ts
npm run build
E2E_DATABASE_URL="mysql://.../badging_e2e" E2E_CONFIRM_DISPOSABLE_DATABASE=true npx playwright test
```

## 3. Unit coverage

Student selection/persistence, eligibility, duplicate protection, rich-text sanitization and conversion, draft deletion eligibility, version creation, first-login classification, notification decision matrix/dedupe, permission evaluation/scopes, department dependency validation, monitoring calculations, deadline classification, export formula sanitization, non-issuance reason validation.

## 4. Integration coverage

Migrations/constraints/FKs, badge signing/issuance with multiple students, enrollment/removal, account creation, first-login persistence, notification queue/attempts/retry, department relationships, delegated authorization, monitoring queries, export authorization, credential hash equality.

## 5. End-to-end scenarios

The 45 scenarios in the approved brief, including: department CRUD and dependency-safe deletion; standard vs delegated faculty creation; delegated approval/self-approval denial; scoped password reset and Admin protection; formatted badge creation/preview; draft deletion; approved revision preserving credentials; searchable multi-select issuance with pagination persistence; duplicate issuance; first-time vs returning student notifications; duplicate-account prevention; removal notification; maroon/blue portals; role denial; monitoring drill-down/filters; department-scope access; authorized/unauthorized exports; existing verification/download/email/import/batch regression; responsive layouts.

## 6. Security testing

Positive/negative for every permission; direct URL/API access with modified IDs; cross-department access; self-escalation; Admin password reset; stale session/revoked permission; bulk/export authorization; concurrent issuance; rich-text XSS payloads; activation replay; account enumeration; formula injection; notification flooding.

## 7. Visual/accessibility testing

Viewports 2560×1440, 1920×1080, 1440×900, 1366×768, 1280×800, 1024×768, 768×1024, 390×844; zoom 80/100/125/150/200%; keyboard/focus/labels/contrast/dialog/scroll/editor/error states; before/after screenshots and overlap/overflow checks.

## 8. Performance testing

Synthetic volumes: 500 students/class, 50 classes, 20 badges, 10k issuances, 2k monitoring rows. Measure list/search/pagination, multi-issue, monitoring aggregates, exports and notification processing; guard against N+1 and full-table loads.

## 9. Credential integrity gate (mandatory)

Record pre-Stage-8 hashes for representative active/revoked/expired/superseded credentials. After migrations and changes, compare `recipientSnapshotJson`, `achievementSnapshotJson`, `issuerSnapshotJson`, `credentialJson`, `signedCredentialJson`, `publicId`, `status`, `signingKeyId`, `expiresAt`, `revokedAt`, and verify public page/JSON-LD/QR/download/status list. Any change is a release blocker.

## 10. Test evidence

Store commands, outputs, screenshots, hashes and datasets under `docs/evidence/stage-8/`. Do not fabricate results; record failures and remediation.
