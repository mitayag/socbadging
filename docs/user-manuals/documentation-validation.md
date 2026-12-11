# Documentation Validation Report — DOC-01

**Document set:** HAU SOC Badging System User Manuals v1.0
**Application baseline:** v1.2.4, commit `966f18be85f35a97e3d71d2750647d90a9004167`, tag `v1.2.4`
**Validation date:** 11 December 2026
**Validation environment:** Isolated documentation deployment (not production)
**Result:** **Accepted for publication with one documented major product limitation** (multi-row batch commit).

## 1. Purpose and scope

This report records how the three manuals were verified against the deployed v1.2.4 application. DOC-01 was documentation-only. No application logic, database schema, authorization rule, email template, or production configuration was changed.

The validation asked four questions:

1. Do the documented workflows exist in v1.2.4 with the labels shown?
2. Do the captured screenshots reflect real, reachable application states?
3. Do the Word and PDF artifacts render correctly and completely?
4. Are any differences between expected and observed behavior disclosed rather than hidden?

## 2. Constraints observed

| Constraint | Result |
| --- | --- |
| Documentation-only change | Met. `git status` contains only `docs/user-manuals/`. |
| No production deployment or production data | Met. Validation used an isolated local deployment and a dedicated `badging_docs` database. |
| No real student data or real credentials | Met. All identities, numbers, classes, badges, and messages are synthetic. |
| No fabricated screenshots or results | Met. All screenshots are Playwright captures of the running v1.2.4 code. |
| Exact deployed interface labels | Met for documented controls; labels were read from the rendered DOM and screenshots. |
| Historical issued credentials preserved | Met. Issuance snapshots were not rewritten after template edits. |
| No Open Badges certification claim | Met. Signing/JSON-LD are described as implemented features only. |

## 3. Environment and evidence

### 3.1 Runtime

| Component | Configuration |
| --- | --- |
| Application | v1.2.4 source at `966f18b`, Next.js development runtime on `http://127.0.0.1:3000` |
| Database | MariaDB 11.8 at `127.0.0.1:3307`, database `badging_docs`, 44 migrations applied |
| Worker | Local issuance/email worker connected to `badging_docs` |
| Signer | Local Open Badges signer at `http://127.0.0.1:3101` |
| Mail | Mailpit SMTP `1025`, web UI `8025` |
| Signing identity | One active Ed25519 `eddsa-rdfc-2022` key plus status list, created by `scripts/bootstrap-local-signing.ts` |
| Browser captures | Playwright Chromium, 1440×900 viewport, 2× device scale (2880 px wide originals) |

### 3.2 Synthetic data set

- Department of Cybersecurity (`CYBER`); course `6ETHACKING` — Ethical Hacking; academic year 2026–2027, 1st Semester.
- Custom delegated role: Course Catalog Encoder.
- Faculty: Prof. Maria Santos (`maria.santos@example.edu`, `SOC-FAC-001`).
- Staff: Ana Reyes.
- Students: Alex Rivera, Bianca Cruz, Carlos Mendoza, Diana Lim, Ethan Tan (`2026-0001`–`2026-0005`).
- Class `9001` / section `DEMO-CYB-401`.
- Badges: `Ethical Hacking Fundamentals` and `Secure Coding Practices`.
- One revoked credential (Ethan Tan) and six active credentials at the end of validation.
- Batch state at the end of validation: 2 `COMMITTED` batches (2 credentials), 4 `READY` batches from repeated multi-row reproduction attempts (0 credentials).

### 3.3 Evidence captured

| Evidence | Count |
| --- | --- |
| Original screenshots | 82 |
| Screenshots used as figures | 80 |
| Supplementary/known-issue screenshots not used as figures | 2 |
| Annotated figures | 8 (`ADM-13`, `ADM-15`, `ADM-28`, `ADM-32`, `ADM-33`, `FAC-31`, `STU-06`, `STU-07`) |
| Manual figures | 80 (Administrator 33, Faculty 34, Student 13) |
| Database checks | Roles, class/roster, template/proposal states, issuance status, revocation, batch status/counts |
| Email checks | Real Mailpit messages for faculty welcome/activation, student welcome/activation, and queued issuance notifications |

Every screenshot is listed with dimensions, SHA-256, annotation copies, and usage status in `screenshot-manifest.json`.

## 4. Functional validation results

| Area | Result | Evidence and notes |
| --- | --- | --- |
| Administrator and faculty sign-in | Pass | Valid credentials reached the correct dashboard; invalid sessions were redirected. |
| Student sign-in, activation, recovery | Pass | Activation from the delivered Mailpit link, password set, sign-in, and recovery screen verified. |
| Role-separated navigation and actions | Pass | Student portal, faculty workspace, and administrator governance were separated; no role bypass was used or needed. |
| Departments, years, terms, catalog | Pass | Created and listed the synthetic department, academic year/term, and course; labels match the manuals. |
| Delegated roles | Pass | Custom role created with scoped permissions; role assignment and permission display verified. |
| Faculty/staff/student account administration | Pass | Create panels, lists, and faculty support actions verified. |
| Class creation, settings, archive view | Pass | Class created, settings reviewed, archived-classes view verified. |
| Roster manual entry and CSV import | Pass | Student added, CSV mapped, validated, committed; roster and welcome-email status verified. |
| Welcome-email queueing | Pass | Mailpit received the student welcome message; activation link worked. |
| Badge design with rich text and artwork | Pass | Two editors, formatting toolbar, skills/alignment/expiry fields, uploaded image, and preview verified. |
| Faculty proposal submission | Pass | Proposal created, submitted, and displayed as pending approval. |
| Administrator approval and publication | Pass | Proposal approved; shared definition and version recorded; approval metadata verified. |
| Shared badge assignment to class | Pass | Approved shared version assigned; class badge list updated. |
| Direct issuance to multiple selected students | Pass | Five credentials created in one direct-issuance action; issued list and counts verified. |
| Batch preview and validation | Pass | Upload, column mapping, readiness preview, and issue-only-ready control verified. |
| Batch commit — one ready row | Pass | Batch became `COMMITTED`, one credential created, `View Credential` opened it. |
| Batch commit — more than one ready row | **Fail (documented)** | Safe unavailable message; transaction rolled back; batch remained `READY`, zero credentials. See D-01. |
| Credential detail and cryptographic status | Pass | Signed credential detail, issuer/key status, JSON-LD control, and verification indicators verified. |
| Public verification | Pass | Active credential verified without sign-in; privacy-limited recipient name shown. |
| Revocation with reason | Pass | Reason required, confirmation enabled only when valid, status became `REVOKED`, audit entry recorded. |
| Revoked public verification | Pass | Public page reflects revoked status after revocation. |
| Downloads and sharing controls | Partial | JSON-LD, image, PDF summary, copy-link, social, email, and QR controls are present. External posts and downloaded file contents were not exercised. |
| Student wallet, detail, profile, notifications, help | Pass | All student routes rendered and were navigable. |
| Monitoring, coverage, reminders | Pass | Administrator and faculty views show coverage, outstanding/overdue counts, and reminder controls. |
| Audit logs | Pass | Issuance and revocation entries present with actor/timestamp context. |
| CSV/XLSX exports | Partial | Controls verified; exported files were not opened in this pass. |
| Backup and issuer settings | Partial | Backup page correctly shows the agent unavailable in this environment; issuer settings reviewed but not saved. |
| Migration tooling (FR-029) | Not covered | Not a routine user workflow; no migration was run. |

## 5. Defects and limitations

### D-01 — Multi-row batch commit fails with a safe unavailable message

**Severity:** Major (feature unavailable; no data loss; workaround exists)
**Status:** Open in v1.2.4; outside DOC-01 scope; disclosed in Faculty §7.3 and Administrator §9.3
**Affected feature:** Batch issuance commit (FR-011)

**Reproduction**

1. As faculty, open a class → **Issued Badges** → batch panel.
2. Select a badge and upload a CSV with three valid ready rows.
3. Choose **Inspect File**, map **Student Number Column** and **Email Column**, then **Validate Preview**. Three rows show as ready.
4. Choose **Issue 3 Credentials**.

**Observed**

- The page reports: *“This batch could not be completed because batch issuance is unavailable right now.”*
- The batch remains `READY` with `issued_count = 0`.
- No `badge_issuances` rows are added.
- The signer independently reports successful signing and verification for the prepared rows, so the failure is in the database commit path, not cryptographic signing.
- Repeating the same flow with one ready row succeeds: the batch becomes `COMMITTED` with one credential.

**Cause (verified in source)**

Batch preparation assigns the same batch claim token to every tuple reservation (`src/modules/issuance/services/batch-commit-service.ts:595`) and validates that token for every prepared row (`:737`). The shared single-issuance commit helper then releases reservations with:

```ts
const released = await tx.issuanceTupleReservation.deleteMany({
  where: { claimToken: prepared.tupleClaim.claimToken },
});
if (released.count !== 1) throw invalidIssuance(prepared.correlationId);
```

(`src/modules/issuance/services/signed-issuance-service.ts:1218–1221`.)

With one row, the delete releases exactly one reservation and the check passes. With N > 1 rows, the first prepared row deletes all N reservations, the `count !== 1` check throws, and the surrounding transaction rolls back. The batch is released back to `READY`, so the UI shows the safe unavailable message.

**Impact and workaround**

- Batch issuance cannot commit more than one ready row.
- There is no partial issuance: the transaction rolls back cleanly.
- Direct multi-student issuance remains available and was verified to create five credentials in one action; the manuals recommend it as the workaround.
- The defect was not fixed because DOC-01 prohibits application changes. It should be tracked as an application defect for a future release.

**Evidence:** `FAC-33-batch-validation-preview.png`, `FAC-34-batch-single-result.png`, `FAC-34-batch-multi-row-error.png` (supplementary), database batch/issuance counts, and signer logs.

### D-02 — Committed single-row batch retains a “Ready” row label

**Severity:** Low (cosmetic; no data impact)
**Status:** Open in v1.2.4; disclosed here, not presented as correct behavior in the manual

After a successful one-row commit, the batch summary correctly reports **1 Issued** and shows **View Credential**, but the result table row still shows disposition **Ready** with message **“Ready to issue.”** The credential exists and opens; the summary and database agree. This is a display inconsistency in the batch result rows, not a second issuance failure.

### D-03 — Backup agent unavailable in the documentation environment

**Severity:** Environmental, not a product defect
**Status:** Expected for this environment

The backup page correctly reports that the backup agent is unavailable rather than pretending a backup exists. No backup or restore was performed. The Administrator manual documents this as an operational readiness state and does not claim a successful backup procedure.

## 6. Document build validation

### 6.1 PDF deliverables

| Manual | Pages | Bookmarks | Figures | PDF title metadata | Result |
| --- | ---: | ---: | ---: | --- | --- |
| Administrator | 41 | 50 | 33 | `HAU SOC Badging System — Administrator Manual` | Pass |
| Faculty | 41 | 47 | 34 | `HAU SOC Badging System — Faculty Manual` | Pass |
| Student | 21 | 35 | 13 | `HAU SOC Badging System — Student Manual` | Pass |

Checks performed:

- A4 page size, cover, document-control page, contents, headers/footers, and “Page X of Y” fields.
- Two-column contents with resolved page numbers.
- Bookmark tree matches chapter/section structure.
- All figure references resolve to an existing original; annotated references resolve to an annotated copy.
- The batch limitation text appears in the Administrator and Faculty PDFs and is absent from the Student manual.
- PDF text is selectable/searchable; metadata titles are set.

### 6.2 DOCX deliverables

| Manual | Word page count | Inline images | Tables | Result |
| --- | ---: | ---: | ---: | --- |
| Administrator | 36 | 34 (33 figures + logo) | 30 | Pass |
| Faculty | 41 | 39 (38 figure parts + logo) | 23 | Pass |
| Student | 20 | 14 (13 figures + logo) | 13 | Pass |

Checks performed:

- Opened each DOCX in Microsoft Word on macOS and exported to PDF without missing-image or repair prompts.
- Cover, document-control page, contents, section page breaks, headers/footers, page-number fields, tables, callouts, and figure captions render.
- No Word lock files or preview artifacts remain in the deliverable folders.
- Word pagination differs slightly from the HTML-to-PDF pagination (expected with reflow); no content is missing.

### 6.3 Screenshot and manifest validation

- 82 originals present; 80 used in manuals; 2 retained as duplicate/known-issue evidence.
- 8 annotated copies present for the 8 annotated figure references.
- Manifest records dimensions, file size, SHA-256, role, caption, manual section, figure number, usage, annotation status, and callout labels.
- No placeholder, broken, or fabricated images were used.

## 7. Privacy and security review

- All people, email addresses, student numbers, badges, and messages are synthetic (`@example.edu` identities and demonstration records).
- Public verification examples use shortened recipient names (for example, “Diana L.”), matching the deployed privacy behavior.
- No production tokens, private signing keys, production passwords, or real student records are included.
- Capture scripts read account passwords from environment variables; `.state/` progress files are gitignored and excluded from the package.
- One-time local activation links visible in email screenshots belong to the isolated environment and are expired/not reusable in production.
- No authentication or authorization control was bypassed or weakened for documentation.

## 8. Assumptions

1. The documentation environment mirrors v1.2.4 behavior; production uses HTTPS and its own issuer/key configuration, so local URLs in issuer/key screenshots are environmental, not product defaults.
2. The deployed release is the authoritative source for labels and behavior; where the manual and UI could diverge in future releases, the UI wins and the manual must be updated.
3. Batch multi-row failure was reproduced consistently and is not a transient network or signer error; single-row success in the same environment isolates it to the commit path.
4. Export file contents and external social posting are outside this validation pass; the manuals describe the controls without asserting that a specific external service accepted a post.
5. FR-029 migration and S3/evidence-attachment operations are administrative deployment concerns, not end-user workflows, and are not documented as user procedures.

## 9. Regeneration and reproducibility

The manual sources and rendered screenshots are sufficient to rebuild both formats without the application runtime. See `README.md` for commands. Rebuild outputs were checked after the final content edit that added the departments result figure (`ADM-05`), including a fresh manifest, Administrator PDF/DOCX, and Word export.

## 10. Acceptance

The three manuals accurately document the verified v1.2.4 workflows and clearly disclose the batch-commit limitation, the batch result-row display inconsistency, the unavailable backup agent in this environment, and the controls that were verified only at the UI level. The package is suitable for publication as DOC-01 with the limitation tracked for a future application fix.
