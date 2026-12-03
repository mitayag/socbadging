# STAGE-8J.5 ROUTE COVERAGE MATRIX

Automated matrix: `docs/evidence/stage-8j/ui-audit/route-coverage.json` (46 inspected routes). Account contexts: Administrator, Faculty, Student, Public.

## Administrator (21)

`/dashboard`, `/faculty`, `/roles-permissions`, `/departments`, `/students`, `/classes`, `/classes/[classId]/students`, `/classes/[classId]/badges`, `/classes/[classId]/issued`, `/classes/[classId]/settings`, `/catalog`, `/library`, `/issued`, `/notifications`, `/audit-logs`, `/settings`, `/account`, `/issued/[issuanceId]`, `/faculty/[userId]/delegation`, `/faculty/[userId]/suspension`, `/backups`.

## Faculty (11)

`/dashboard`, `/classes`, class roster/badges/issued/settings, `/library`, `/issued`, `/monitoring`, `/profile`, `/account`.

## Student (6)

`/student`, `/student/badges`, `/student/badges/[issuanceId]`, `/student/notifications`, `/student/profile`, `/student/help`; public activation/recovery/login routes also checked.

## Public (7)

`/login`, `/student/login`, `/credentials/[publicId]` active/expired/revoked/invalid, `/faculty/activate/[token]`.

## Not separately exercised

- Modal dialogs were inspected through their host pages and existing Stage 8 E2E workflows; not every dialog was screenshotted.
- Batch issuance result page and notification detail were inventoried but not included in this 43-route capture due fixture availability.
- Delegated faculty navigation varies by assigned permission; covered by Stage 8 roles E2E rather than a separate persistent audit account.
