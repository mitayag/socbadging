# HF-08 — Rich-Text Formatting, Existing Badge Editing and v1.2.3 Deployment

**Classification:** HF-08 COMPLETE WITH ADVISORIES — v1.2.3 DEPLOYED — OWNER ACCEPTANCE PENDING
**Date:** 2026-12-09
**Branch:** `hotfix/rich-text-rendering`
**Baseline:** v1.2.2 — `3ffd302`
**Implementation / deployed commit:** `aaefa040c52888a4801c348829609fa6adacd821`
**Release:** v1.2.3 — https://github.com/mitayag/socbadging/releases/tag/v1.2.3
**Production:** https://socbadging.hausoc.org
**Elapsed execution:** approximately 39 minutes

## 1. Confirmed root causes

1. **Missing list markers (editor, Preview, Badge Library):** Tailwind v4 Preflight applies
   `ol, ul, menu { list-style: none }` globally. The scoped rich-text rules restored padding but
   never restored `list-style`, so semantic `<ul>/<ol>/<li>` existed while markers rendered as
   `list-style-type: none`.
2. **Flattened issued badge content:** `credential-snapshot.ts` intentionally converts Description
   and Criteria to plain text for the signed Open Badges narrative. The issued, Student Portal and
   public pages then rendered only that plain narrative, so stored HTML lists appeared as one
   continuous text block.

Both were reproduced against the pre-fix build; the computed editor list style was `none`.

## 2. Corrections

- Scoped list styling to `.rich-text-content` and `.rich-text-rendered` only:
  `disc` bullets, `decimal` numbering, nested `circle`/`square` bullets, nested `lower-alpha`/
  `lower-roman` numbering, `display: list-item`, and indentation. Navigation menus, tables and
  unrelated lists are unaffected.
- Added `resolveIssuanceDisplayContent`, which returns sanitized rich-text from the badge template
  linked to an issuance only when the template `updatedAt` still matches the issuance snapshot's
  `templateUpdatedAt`. Shared templates are immutable; edited class templates fall back to the
  original plain snapshot rather than retroactively changing history.
- Admin issued detail, Student Portal credential detail and the public credential page now render
  the sanitized rich-text representation. The signed credential JSON, identifiers and signatures
  are unchanged; plain narrative is retained for Open Badges interoperability.
- No editor library, form field, workflow, permission, approval stage or database schema changed.

## 3. Validation results

| Gate                          | Result                                     |
| ----------------------------- | ------------------------------------------ |
| Prettier                      | Pass                                       |
| ESLint                        | Pass (`--max-warnings=0`)                  |
| TypeScript                    | Pass                                       |
| Production build              | Pass (Next.js 16.4.6)                      |
| Unit tests                    | 157 files, 1122 tests passed               |
| Targeted integration          | 5 files, 26 tests passed                   |
| HF-08 Playwright              | 4 passed (desktop + mobile)                |
| Regression Playwright         | 18 passed (HF-06, HF-07, Stage 8D, v1.1.2) |
| GitHub Quality CI (`aaefa04`) | Success — run `48219728866`                |
| Database migrations           | 43 (unchanged)                             |

HF-08 browser checks assert computed `list-style-type`, nested indentation, Preview markers,
save/reopen, Badge Library rendering, and issued/Student/Public rendering from a synthetic
issuance. The issued-page test also asserts the signed and legacy credential JSON are byte-for-byte
unchanged by display resolution. Firefox launch was blocked by the local macOS sandbox before any
app code ran; Chromium desktop/mobile and WebKit mobile passed.

Existing badge editing was regression-tested through v1.1.2 draft editing and the HF-06/HF-07
proposal/version flows. No editing permission or lifecycle rule changed.

## 4. Production safety and deployment

- Encrypted backup `backup-2026-12-09T03-18-19-343Z-9873d330.enc`, 7,624,083 bytes.
- SHA-256 `ab793e5fc9901a9f87c90dbe0ffd95cf3b9a3917627b3d25570764d5e0222dad`;
  verification `verified: true`, 23 media entries.
- Isolated restore drill into `hau-soc-badging-drill` matched every count and fingerprint.
  The systemd `PrivateTmp=true` limitation on the agent HTTP drill endpoint persists, so the
  established direct restore-script procedure was used; systemd isolation was not weakened.
- Web-only deployment: `hau-soc-badging-web:v1.2.3-aaefa04`. Worker, database, signer, backup
  agent, media, secrets, SMTP and reverse proxy were preserved.
- Old unused v1.1.x images were removed to restore backup storage headroom; v1.2.0, v1.2.1 and
  v1.2.2 rollback images were preserved.

## 5. Production verification

| Check                               | Result                         |
| ----------------------------------- | ------------------------------ |
| Public HTTPS `/api/health`          | 200, readiness `ready`         |
| Database / worker / signer / backup | all ready                      |
| Migration count                     | 43                             |
| Public credential page and API      | 200                            |
| Existing issued list display        | markers visible (`disc`, 8 li) |
| Production bundle list styles       | present                        |
| `GET /login`                        | 200                            |

Historical fingerprints before and after deployment are identical:

| Fingerprint           | Value                              |
| --------------------- | ---------------------------------- |
| Issuances             | `066c2b815885267f410e7fda069c6304` |
| User credentials      | `402a9bddc4fcda98d95006c4e5f77b5c` |
| Enrollments           | `6bf4972be747d061cffab45f4112661e` |
| Class IDs             | `6ddb122a8358c232b674fc98752e19f1` |
| Badge definitions     | `67430c5b4311f366944e854647b19b17` |
| Badge versions        | `851a9da08289b1649ffc416a2d43b15b` |
| Signing key ID/status | `cmw3a5v7k00000jmg13bywo4h:ACTIVE` |

## 6. Remaining advisories

1. Authenticated production UI acceptance was not executed: no approved active production test
   credentials were available. No personal administrator credential was used and no production
   account was created. Authenticated editor, edit and list flows passed locally.
2. The backup-agent HTTP drill endpoint still fails under `PrivateTmp=true`; direct restore scripts
   pass. Pre-existing. Off-site replication remains unconfigured.
3. Historical signed credentials whose formatting was already irreversibly flattened, or whose
   linked class template was edited after issuance, fall back to the original plain narrative.
   Their signed content is not rewritten or reconstructed.
4. Local Firefox browser launch is blocked by the macOS sandbox; not a product failure.
5. Pre-existing signer key display name `staging-2026-11` is unchanged.

## 7. Owner acceptance checklist

- [ ] Sign in as Administrator or Faculty.
- [ ] Create/Edit a badge and apply bulleted and numbered lists; markers are visible while editing.
- [ ] Toggle Preview; bullets and numbering are visible and correctly indented.
- [ ] Save, reopen the badge, and confirm the list structure and other formatting persist.
- [ ] Convert previously created plain text into a list and save.
- [ ] Open an issued badge, Student Portal detail and public verification page; markers are visible.
- [ ] Confirm font family, font size, font color, highlight, links and tables still work.
- [ ] Confirm HF-06 fields, approval/versioning, permissions and issuance are unchanged.
