# Feature and Screen Inventory — DOC-01

This inventory maps the verified v1.2.4 functionality and representative screens to the three user manuals. It is the coverage companion to `screenshot-manifest.json` and `documentation-validation.md`.

**Status key**

- **Verified** — exercised in the isolated documentation deployment; where applicable, database or delivery state was checked.
- **UI verified** — screen and controls were verified visually and in the page DOM, but the downstream external action was not exercised end to end.
- **Limited** — a known product limitation affects the happy path; the workaround is documented.
- **Not covered** — intentionally outside the manual scope or not available in the documentation environment.

## 1. Role capability matrix

| Capability | Administrator | Faculty | Student | Public verifier |
| --- | --- | --- | --- | --- |
| Sign in, recover/activate access | Yes | Yes | Yes | No account required |
| Institutional setup (departments, years, terms, catalog) | Yes | Read-only use | — | — |
| Manage roles and delegated scope | Yes | Delegated roles by assignment | — | — |
| Create/manage faculty and staff accounts | Yes | No | No | No |
| Create/manage student records | Yes | Via class roster | Own profile only | No |
| Create/manage class sections | Oversight | Own classes | — | — |
| Import and validate rosters | Oversight | Yes | — | — |
| Design class badge templates | No (governance only) | Yes | — | — |
| Propose shared badges | Review/approve | Yes | — | — |
| Approve, publish, version, archive definitions | Yes | No | — | — |
| Assign approved shared badges | Yes | Yes (own classes) | — | — |
| Issue credentials | Oversight | Yes | — | — |
| Revoke credentials | Oversight | Yes, with reason | No | — |
| View wallet and downloads | — | — | Yes | Public JSON/PDF/image |
| Verify credential status | Yes | Yes | Yes | Yes, no sign-in |
| Monitor coverage and reminders | Institution-wide | Own classes | — | — |
| Audit logs | Yes | No | No | No |
| Backups and issuer settings | Yes | No | No | — |

## 2. Functional requirement coverage

| Requirement | Status | Manual sections | Evidence |
| --- | --- | --- | --- |
| **FR-001 Authentication** | Verified | Admin §2.1; Faculty §2.1–2.2; Student §2–3 | ADM-01, FAC-01–03, STU-01–03, STU-12 |
| **FR-002 RBAC** | Verified | Admin §1.4, §3.5, §4; Faculty §1; Student §1 | Role-separated navigation and server-side access in captured sessions |
| **FR-003 Faculty accounts** | Verified | Admin §4.1, §4.4 | ADM-13, ADM-14, ADM-33; faculty activation and support flows |
| **FR-004 Class management** | Verified | Faculty §3; Admin §5 | FAC-05–07, FAC-31, FAC-32; class created and archived list reviewed |
| **FR-005 Roster** | Verified | Faculty §4.1, §4.3 | FAC-08, FAC-13, FAC-27, FAC-28 |
| **FR-006 Roster import** | Verified | Faculty §4.2 | FAC-09–12; upload, mapping, validation preview, and commit completed |
| **FR-007 Badge templates** | Verified | Faculty §5 | FAC-14–16; rich-text template created, previewed, listed |
| **FR-008 Badge image** | Verified | Faculty §5.2, §5.5 | FAC-14, FAC-15; uploaded artwork rendered at wallet and preview sizes |
| **FR-009 Badge criteria** | Verified | Faculty §5.2–5.3 | FAC-14, FAC-15; criteria, skills, alignment captured |
| **FR-010 Individual issuance** | Verified | Faculty §7.2 | FAC-21–23; five individual credentials created through direct issuance |
| **FR-011 Batch issuance** | **Limited** | Faculty §7.3; Admin §9.3 | FAC-33 preview verified; FAC-34 single row verified; multi-row commit defect documented |
| **FR-012 Unique credential** | Verified | Faculty §7.4; Student §4 | FAC-24; STU-06; distinct internal and public identifiers observed |
| **FR-013 Verification** | Verified | Student §5; Admin §7.2 | STU-07; active public verification and revoked public verification (STU-11) |
| **FR-014 Sharing** | UI verified | Student §5.3–5.4 | STU-06, STU-07; copy-link, LinkedIn, Facebook, X, email, QR controls present; external flows not posted |
| **FR-015 Credential export** | UI verified | Student §4.4 | STU-06, STU-07; JSON-LD, badge image, and PDF summary controls present; files not diffed |
| **FR-016 Revocation** | Verified | Faculty §7.6; Student §4.3, §6.4 | FAC-25, FAC-26, STU-11; reason and timestamp recorded; public status changed to revoked |
| **FR-020 Audit log** | Verified | Admin §8.2 | ADM-24, ADM-30; issuance and revocation events present |
| **FR-021 Search/filter** | Verified | Admin §3–9; Faculty §3–8; Student §4–5 | Filters exercised on classes, library, issued credentials, monitoring, and rosters |
| **FR-022 Exports** | UI verified | Admin §7.3; Faculty §8 | Export CSV/XLSX controls present; files not opened in this pass |
| **FR-023 System settings** | UI verified | Admin §9.2 | ADM-26; issuer fields, logo path, support contact, public sharing reviewed |
| **FR-024 Course catalog** | Verified | Admin §3.4; Faculty §3.2, §3.3 | ADM-08–10; FAC-06, FAC-31; class mapped to standardized course |
| **FR-025 Central badge library** | Verified | Admin §6; Faculty §6 | ADM-22, ADM-32; shared definition and usage visible |
| **FR-026 Approval/versioning** | Verified | Admin §6.2, §6.5; Faculty §6.2 | ADM-19–21, ADM-32; proposal approved, version history and reviews present |
| **FR-027 Shared assignment** | Verified | Faculty §6.3; Admin §6.4 | FAC-20; ADM-32; assignment used for issuance |
| **FR-028 Governance** | Verified | Admin §3.5, §6; Faculty §6 | Faculty read-only approved definitions; administrator-only approval |
| **FR-029 Migration** | Not covered | — | Historical migration/dry-run is an administrative data operation outside the user manual scope |

## 3. P1 and alignment coverage

| Capability | Status | Manual sections | Evidence / note |
| --- | --- | --- | --- |
| Optional expiration rules | Verified | Faculty §5.2; Student §4; Admin §7 | 365-day expiry shown in credential detail and public page |
| Cryptographic signing / JSON-LD | Verified | Student §4.4–4.5; Admin §9.3 | FAC-24, STU-06, STU-07 show cryptographic verification and signed JSON-LD controls |
| Email notification | Verified | Faculty §4.3, §7.5; Student §2 | Welcome email queued and delivered; activation completed from the real Mailpit message |
| Issuance analytics / monitoring | Verified | Admin §7.3; Faculty §8 | ADM-28, FAC-29 show coverage, outstanding, overdue, exports, reminders |
| Backup automation | Not covered (agent unavailable) | Admin §9.1 | ADM-25 documents agent readiness and the safe unavailable state; no backup was created |
| Evidence attachments | Not covered | — | No evidence-attachment workflow was exercised or documented |
| S3-compatible object storage | Not covered | — | Deployment storage backend is operational detail, not a user workflow |
| Open Badges certification | Not claimed | — | No 1EdTech conformance/certification claim is made |

## 4. Screen inventory and manual placement

### Administrator

| Screen | Representative route | Screenshot | Manual |
| --- | --- | --- | --- |
| Sign in | `/login` | ADM-01 | §2.1 |
| Dashboard | `/` | ADM-02 | §2.2 |
| Account settings | `/account` | ADM-27 | §2.3–2.4 |
| Departments / create / result | `/departments` | ADM-03–05 | §3.1 |
| Academic years | `/academic-years` | ADM-06 | §3.2 |
| Academic terms | `/academic-terms` | ADM-07 | §3.3 |
| Course catalog / create / result | `/catalog` | ADM-08–10 | §3.4 |
| Roles / create custom role | `/roles` | ADM-11–12 | §3.5 |
| Faculty management / create | `/faculty` | ADM-13–14 | §4.1 |
| Staff management / create | `/staff` | ADM-15–16 | §4.2 |
| Student accounts / create | `/students` | ADM-17–18 | §4.3 |
| Faculty support | `/faculty-support` | ADM-33 | §4.4 |
| Classes | `/classes` | ADM-31 | §5.1 |
| Badge approval queue | `/library?scope=queue` | ADM-19 | §6.2 |
| Proposal review | `/library/...` | ADM-20 | §6.2 |
| Approved badge | `/library/...` | ADM-21 | §6.2 |
| Shared library | `/library` | ADM-22 | §6.3 |
| Badge definition detail | `/library/...` | ADM-32 | §6.3–6.5 |
| Issued credentials | `/issued` | ADM-29 | §7.1 |
| Badge issuance monitoring | `/monitoring` | ADM-28 | §7.3 |
| Notifications | `/notifications` | ADM-23 | §8.1 |
| Audit logs | `/audit-logs` | ADM-24, ADM-30 | §8.2 |
| Backup & restore | `/backups` | ADM-25 | §9.1 |
| Issuer settings | `/settings` | ADM-26 | §9.2 |

### Faculty

| Screen | Representative route | Screenshot | Manual |
| --- | --- | --- | --- |
| Activation email | Mailpit message | FAC-01 | §2.1 |
| Set password / success | `/faculty/activate/{token}` | FAC-02–03 | §2.1 |
| Dashboard | `/` | FAC-04 | §2.2 |
| My classes / create / result | `/classes` | FAC-05–07 | §3.1–3.2 |
| Class settings / archived | `/classes/{id}/settings`; `/archived` | FAC-31–32 | §3.3–3.4 |
| Roster / import upload / mapping / review / complete | `/classes/{id}/students` | FAC-08–13 | §4.1–4.2 |
| Welcome email dialog / queued | `/classes/{id}/students` | FAC-27–28 | §4.3 |
| Create badge / preview / list | `/classes/{id}/badges` | FAC-14–16 | §5.2–5.4 |
| Propose badge / detail / pending | `/library` | FAC-17–19 | §6.2 |
| Shared badge assigned | `/classes/{id}/badges` | FAC-20 | §6.3 |
| Direct issuance / result / issued list | `/classes/{id}/issued` | FAC-21–23 | §7.2 |
| Batch validation / single-row result | `/classes/{id}/issued` | FAC-33–34 | §7.3 |
| Credential detail / revoke / revoked | `/issued/{id}` | FAC-24–26 | §7.4–7.6 |
| Badge issuance monitoring | `/monitoring` | FAC-29 | §8.1 |
| All issued badges | `/issued` | FAC-30 | §8.2 |

### Student

| Screen | Representative route | Screenshot | Manual |
| --- | --- | --- | --- |
| Welcome email | Mailpit message | STU-01 | §2.1 |
| Set password / success | `/student/activate/{token}` | STU-02–03 | §2.2 |
| Student sign-in / recovery | `/student/login`; `/student/recover` | STU-12–13 | §3.1–3.2 |
| Overview | `/student` | STU-04 | §3.3 |
| My badges | `/student/badges` | STU-05 | §4.1 |
| Badge detail | `/student/badges/{issuanceId}` | STU-06 | §4.2–4.5 |
| Public verification | `/credentials/{publicId}` | STU-07 | §5.1–5.2 |
| Profile | `/student/profile` | STU-09 | §6.1 |
| Notifications | `/student/notifications` | STU-08 | §6.3 |
| Help | `/student/help` | STU-10 | §6.3 |
| Revoked public verification | `/credentials/{publicId}` | STU-11 | §6.4 |

## 5. Known limitations and gaps

1. **Batch commit with multiple ready rows** — v1.2.4 returns a safe unavailable error after signing and creates no credentials. Documented in Faculty §7.3 and Admin §9.3; reproduction in `documentation-validation.md`.
2. **Backup agent unavailable in the documentation deployment** — the page correctly reports the unavailable state; no backup/restore was exercised. Documented in Admin §9.1 as an operational readiness check, not as a successful backup procedure.
3. **External sharing and export files** — controls were verified, but posts to social networks and downloaded file contents were not exercised end to end.
4. **Migration tooling** — FR-029 is not a routine user workflow and was not exercised.
5. **Open Badges certification** — not claimed or implied.

## 6. Coverage summary

- 3 role-based manuals, 103 PDF pages total.
- 80 of 82 captured originals used as manual figures; 2 retained as supplementary/known-issue evidence.
- 8 annotated figures with numbered callouts.
- All 26 functional requirement IDs mapped: 20 verified, 4 UI-verified, 1 limited (batch multi-row commit), and 1 not covered (migration).
