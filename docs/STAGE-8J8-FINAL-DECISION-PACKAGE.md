# STAGE-8J.8 FINAL DECISION PACKAGE

**Final commit:** pending commit after this report
**Final migration count:** 37
**Overall classification: RELEASE BLOCKED**

## Closed in targeted closure

- Explicit faculty target-account authorization (no department-only inference), Admin grant/revoke UI, Program Coordinator-style integration tests, Admin-imposed suspension override denial.
- FacultyNotification Brevo webhook correlation and test.
- Backup download recent-password reauthentication with 5-minute account/job-bound grants; unauthorized/expired/invalid token denial.
- Backup agent authenticated GCM encryption, tamper/wrong-pass rejection, import, concurrency guard, capacity/health endpoint, systemd unit/env example.
- Backup security tests: unauthorized/wrong token 401, traversal 404, malicious filename 400, concurrent 200/500 rejection.
- Performance benchmark: 1,050 students; route medians 17–62ms; 25 concurrent dashboards 490ms; backup 995ms; verify 127ms; drill PASS.
- CSS zoom/reflow checks 80–200% on principal routes: zero document overflow.
- Technical Privacy Impact Assessment completed.
- Final Trivy register: 61 unique Critical/High findings.

## Still blocking release

1. **Container risk decision:** 2 Critical / 59 High per image; zlib/MiniZip and Next-vendored Windows-only cross-spawn assessed but remaining Debian High findings need owner/infrastructure disposition. No blanket acceptance.
2. **DPO/legal approval** and approved privacy retention/off-site/key custody policies.
3. Native browser zoom and screen-reader verification not executed; manual acceptance checklist required.
4. Program Coordinator browser persona and remaining delegated reminder/multi-faculty grouping tests not completed.
5. Backup administrator success/failure email notifications and production backup-agent installation/secret provisioning not completed.
6. Performance tiers 5,000/10,000 and sustained 50–100 concurrency not executed.
7. Legacy CBC backup conversion procedure remains documented but not automated.
8. Time-limited suspension expiry is enforced at login/protected-request boundaries; no background expiry scheduler/notification.

## Owner decisions required

- Accept/remediate residual container High findings and base-image policy.
- Approve backup schedule/retention/off-site destination/key custody.
- Approve post-release backup email notifications or defer.
- Authorize performance/zoom/screen-reader acceptance bounds.
- Authorize DPO/legal/infrastructure review.

## Production

No production access, migration, deployment, restoration, real issuance, external email, push, merge or tag occurred.
