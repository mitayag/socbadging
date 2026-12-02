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

5 vulnerabilities: critical `cross-spawn` (Windows batch injection), high `effect`/transitive Prisma tooling, moderate Next.js 16.4.3 advisories, plus transitive high findings. Next.js fix requires 16.4.6 outside the pinned range. No automatic major upgrade applied.

## Residual risks

- Dependency advisories require an owner-approved compatible upgrade and full regression.
- No formal penetration test, CSRF/session review or monitoring disclosure test beyond automated authorization checks.
- Privacy/DPO review outstanding.
