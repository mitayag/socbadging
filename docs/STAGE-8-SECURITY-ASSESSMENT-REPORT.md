# STAGE-8 SECURITY ASSESSMENT REPORT

## Controls verified

- Server-side RBAC with OWN/CLASS/COURSE/DEPARTMENT/SCHOOL scopes.
- Delegated faculty reset denies Admin/out-of-scope targets, revokes sessions, rate-limits and audits.
- Rich text sanitizer removes scripts, events, unsafe URLs/CSS; allowed fonts/sizes/colors/styles.
- Student portal account-type boundaries; activation tokens 48h, single-use, hash-only, concurrency-rotation and retry ambiguity handling.
- Brevo webhook signature/idempotency and enrollment event projection.
- Monitoring/export authorization and formula-injection escaping.
- Direct issuance eligibility, duplicate prevention and idempotency.

## npm audit

After controlled remediation, `npm audit --omit=dev` reports **3 high** advisories limited to `effect` / `@prisma/config` / `prisma` CLI tooling. `cross-spawn`, `brace-expansion`, `js-yaml`, `undici`, `vite`, `vitest`, TypeScript-ESLint and Next.js advisories were remediated within compatible ranges; Next.js was updated to 16.4.6. The remaining effect fix requires the Prisma 8 release-candidate major path and was not force-applied.

## Residual risks

- Dependency advisories require an owner-approved compatible upgrade and full regression.
- No formal penetration test, CSRF/session review or monitoring disclosure test beyond automated authorization checks.
- Privacy/DPO review outstanding.
