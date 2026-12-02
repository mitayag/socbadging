# STAGE-8 PRODUCTION DEPLOYMENT PLAN (NOT AUTHORIZED HERE)

1. Obtain separate deployment authorization.
2. Take and verify a fresh production backup; test restoration.
3. Rehearse 22→31 migrations on a production-equivalent clone with representative data.
4. Capture pre-migration credential hashes/signatures/public URLs.
5. Freeze writes, deploy application image, run `prisma migrate deploy`, verify health/signing/worker.
6. Compare post-migration credential payloads/signatures, counts, logins and audit continuity.
7. Roll back application and database per rollback plan on any credential-integrity or data-loss failure.
8. Reconcile reports with the institution; obtain DPO/owner sign-off.

No production steps were executed.
