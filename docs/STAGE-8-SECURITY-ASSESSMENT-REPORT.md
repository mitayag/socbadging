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

8J.3/J.4: production npm audit is **0 vulnerabilities** after a tested `effect@3.22.1` override; Prisma generate/validate/migrate/integration pass. Next.js 16.4.6, refreshed base image, worker/signer non-root. Trivy still finds 2 critical / 65 high base-OS/vendor findings requiring owner risk decisions. See `STAGE-8J3-DEPENDENCY-SECURITY-REPORT.md` and `STAGE-8-VULNERABILITY-MANAGEMENT-POLICY.md`.

## Residual risks

- Dependency advisories require an owner-approved compatible upgrade and full regression.
- No formal penetration test, CSRF/session review or monitoring disclosure test beyond automated authorization checks.
- Privacy/DPO review outstanding.

FR-S8-010 adds server-enforced suspension that deletes sessions, invalidates activation/reset tokens, blocks login/protected operations and preserves historical credentials; delegated suspension requires explicit permission + department scope and denies self/Admin/out-of-scope targets. Faculty activation tokens are hash-only, 48h, single-use.
