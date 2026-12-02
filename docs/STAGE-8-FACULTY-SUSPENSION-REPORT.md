# STAGE-8 FACULTY SUSPENSION AND REACTIVATION REPORT (FR-S8-010)

**Status:** Implemented and tested with documented advisories.

## Implemented

- Permissions: `faculty.suspend`, `faculty.reactivate`, `faculty.suspension.view`.
- Admin school-wide authority; delegated officials require explicit permission and matching DEPARTMENT scope. OWN/CLASS/COURSE scopes do not grant account suspension authority. Self, Administrator, higher-privileged and out-of-scope targets are denied.
- Suspension sets `SUSPENDED`, increments session version, deletes sessions, invalidates activation and password-reset tokens, queues notification, and writes immutable history/audit.
- Suspension supports mandatory reason, optional internal remarks, indefinite default or time-limited `expiresAt`.
- Reactivation restores `ACTIVE`, requires a new session, preserves password/roles/history, queues notification and writes history.
- Current actor rejects suspended accounts server-side, denying pages, APIs, issuance, monitoring, exports and delegated operations. Existing credentials/classes remain untouched.
- Faculty Access page shows status, roles, suspend/reactivate forms and suspension history; Faculty Management exposes status/activation/login/welcome columns.
- Time-limited suspension is checked during login and protected-request actor resolution.

## Evidence

- Integration: admin suspension/reactivation, session revocation, password preservation, duplicate prevention, department scope, out-of-scope/self/Admin denial, history, activation.
- Screenshots: `docs/evidence/stage-8j/faculty-lifecycle/{faculty-access-history,faculty-suspended,suspended-login-denied}.png`.
- Isolated notification queue; no external email.

## Advisories

- Time-limited suspension auto-restoration requires a login/protected request; there is no background expiration scheduler.
- Notification webhook correlation for FacultyNotification is not yet added.
- Dedicated Chairperson/Program Coordinator browser-persona screenshots are not captured; authorization is covered by integration role/scope tests.
- Multi-department faculty require explicit department scope matching; no school-wide inference.
