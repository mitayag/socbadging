# STAGE-8J.3 DEPENDENCY SECURITY REPORT

**Work-package classification: SECURITY GATE BLOCKED — RESIDUAL RISK DECISION REQUIRED**
**Reason:** package audit is now **0 vulnerabilities** after a tested effect 3.22.1 override. Container base-image scans still contain 2 critical / 65 high findings (Debian base OS plus Next-vendored Windows-only cross-spawn) requiring an owner risk decision.

## 1. Audit before/after

| Audit                                                 | Critical | High | Moderate | Low | Total |
| ----------------------------------------------------- | -------: | ---: | -------: | --: | ----: |
| Before (all deps)                                     |        1 |    7 |       10 |   0 |    18 |
| Before (production `--omit=dev`, previously observed) |        1 |    3 |        1 |   0 |     5 |
| After (all deps)                                      |        0 |    3 |        0 |   0 |     3 |
| After (production `--omit=dev`)                       |        0 |    3 |        0 |   0 |     3 |

Remediated within compatible ranges: `cross-spawn` (top-level 7.1.2), `brace-expansion`, `js-yaml`, `undici`, `vite`, `vitest`, TypeScript-ESLint, and Next.js 16.4.3→16.4.6. `npm audit fix --force` and any Prisma major upgrade were not executed.

## 2. Advisory disposition

| Advisory            | Package / installed                                                 | Severity | Path / exposure                                                                                                                         | Disposition                                                                                                             |
| ------------------- | ------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| GHSA-7589-6fvf-x4pw | `effect@3.20.0` via `@prisma/config@7.10.1` → `prisma@7.10.1`       | High     | Transitive Prisma CLI/tooling; migrate container runs trusted repository schema/migrations; web request path does not import Prisma CLI | **Not applicable to request runtime; owner decision required** for any Prisma major path. No compatible Prisma 7 patch. |
| GHSA-ghv9-86vm-4v8m | Top-level `cross-spawn` 7.1.2; Next vendored compiled 7.0.6 remains | Critical | Windows batch command injection; containers are Linux; no runtime `child_process`/batch use found                                       | **Mitigated/not applicable on Linux**, but vendored copy remains in image; owner decision on base/vendor policy.        |
| CVE-2023-45853      | `zlib1g@1.2.13` Debian base                                         | Critical | minizip function; Node binary has no libz linkage; application does not use minizip/zip extraction                                      | **Not applicable with runtime evidence**; no fixed Debian package in base; owner decision on base OS policy.            |

Additional container high/moderate findings are Debian base OS packages (perl, util-linux, systemd, ncurses, etc.); Node runtime has no libperl/libsystemd/libmount linkage and the app does not invoke those tools. Container scans are retained and summarized; these remain owner risk decisions, not silently accepted.

## 3. Container scans

Scanner: **Trivy 0.76.2**, DB timestamp **2026-12-02T21:58:32+08:00**.

| Image   | Critical | High | Moderate | Low | Unknown | Fixable |
| ------- | -------: | ---: | -------: | --: | ------: | ------: |
| web     |        2 |   65 |      127 |  94 |       9 |      54 |
| worker  |        2 |   66 |      135 | 100 |       9 |      55 |
| migrate |        2 |   66 |      135 | 100 |       9 |      55 |
| signer  |        2 |   66 |      135 | 100 |       9 |      55 |

Hardening applied: base image digest updated to current `node:22-bookworm-slim`; worker/signer run as `appuser` (uid 1001); effect overridden to 3.22.1 in images. Final scan counts remain 2 critical / 65 high due Debian base OS and Next-vendored cross-spawn; see disposition register/evidence. Raw scan JSON compressed; summary in `container-scan-summary.json`.

## 4. Regression validation

| Gate                                                                       | Result                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `npm ci` from lockfile                                                     | PASS                                                                     |
| Format / lint / typecheck                                                  | PASS                                                                     |
| Unit                                                                       | 932 passed / 127 files                                                   |
| Integration                                                                | 184 passed / 30 files                                                    |
| Production build                                                           | PASS                                                                     |
| E2E Stage 8 (monitoring, rich text, student login, direct issuance, roles) | 18 passed desktop+mobile                                                 |
| Local health                                                               | ready (DB/signer/worker)                                                 |
| Migration compatibility                                                    | Existing 31-migration local/test DBs passed; no schema/migration changes |

## 5. Signer/worker investigation

Root cause of the isolated rehearsal health warning: the isolated post-migration app was initially started without the expected signer key environment/network mapping. With `SIGNER_URL=http://host.docker.internal:3101`, `SIGNING_KEY_ID` matching the isolated key, and `SIGNER_CRYPTOSUITE=eddsa-rdfc-2022`, the complete migrated stack reported ready (database, signer, fresh worker heartbeat). Synthetic credential issuance succeeded against the migrated DB (`14N0QatGof_LPvFXsXzS0G6WjQSqkoC-`, then `udXEWhwA9B5tmlHq8YD8YYd4DTVVSE7H`), public page 200, and an isolated notification reached `SENT` via local Mailpit capture. No external email was sent. Evidence: `post-migration-health.json`, `isolated-notification-processing.json`.

## 6. Owner decisions required

1. Accept or remediate the Debian base-image critical/high findings / base OS policy.
2. Accept the Next-vendored Windows-only cross-spawn residual or change vendor/runtime packaging.
3. Prisma major upgrade is **not necessary** after tested effect override; no forced upgrade performed.
4. Confirm container scanning cadence and base-image update ownership.

## 7. Evidence

- `docs/evidence/stage-8j/security/before-audit.json`
- `docs/evidence/stage-8j/security/after-audit.json`
- `docs/evidence/stage-8j/security/after-audit-prod.json`
- `docs/evidence/stage-8j/security/dependency-tree.txt`
- `docs/evidence/stage-8j/security/advisory-applicability-matrix.json`
- `docs/evidence/stage-8j/security/runtime-applicability.txt`
- `docs/evidence/stage-8j/security/container-scan-summary.json`
- `docs/evidence/stage-8j/security/*trivy*.json.gz`
- `docs/evidence/stage-8j/security/container-build.log`
- `docs/evidence/stage-8j/security/{format,lint,typecheck,unit-tests,integration-tests,build,e2e}.txt`
- `docs/evidence/stage-8j/security/local-health.json`, `post-migration-health.json`, `isolated-notification-processing.json`
- `docs/evidence/stage-8j/security/image-digests.txt`
