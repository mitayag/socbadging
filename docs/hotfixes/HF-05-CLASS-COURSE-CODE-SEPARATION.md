# HF-05 — Class Code and Course Code Separation

**Classification:** HF-05 COMPLETE WITH ADVISORIES — v1.2.1 DEPLOYED — OWNER ACCEPTANCE PENDING
**Date:** 2026-12-08
**Production:** https://socbadging.hausoc.org
**Host:** `badging-server` (`root@100.126.199.26`), Ubuntu 22.04.5 LTS, Linux AMD64
**Application directory:** `/opt/socbadging`
**Compose project:** `hau_soc_badging_stage2`
**Baseline:** v1.2.0 / `5833188`
**Deployed application commit:** `1386909`
**Release:** v1.2.1 — https://github.com/mitayag/socbadging/releases/tag/v1.2.1
**Elapsed execution:** approximately 33 minutes

## 1. Root cause

The Class entity reused `course_code` as both the scheduled class identifier and the centralized
Course Code, while `title` held either a descriptive class title or the Course Code. The Create/Edit
forms consequently asked Faculty to enter course information twice and had no dedicated Class Code.
One centralized Course (`2292 — 6ADET`) also stored a scheduled Class Code as its Course Code.

## 2. Implemented corrections

- Added a dedicated nullable `classes.class_code` field for legacy compatibility, with a unique
  scope of `(class_code, academic_period_id)` and a search index. New classes require it.
- Create Class now collects Class Code, Course Code (searchable combobox), read-only Course Title,
  Section, Academic Year, Academic Calendar, Academic Term and Description.
- Course Code and title are derived server-side from the selected centralized Course; client-supplied
  titles are ignored. Course selection is validated server-side against active catalog Courses.
- Edit Class reuses the same structure, permits Class Code/Section correction, and preserves the
  existing Faculty lock on changing a mapped Course association. Administrator correction remains
  available through the existing mapping mechanism.
- My Classes, Archived Classes, Class Settings, Class tabs, Catalog mapping selector and Course
  Catalog now distinguish Class Code, Course Code, Course Title and Section. Search covers all four.
- Course Catalog shows associated classes as `Class Code / Section`.
- Mapping a class now derives both Course Code and the official Course Title from the centralized
  Course.

## 3. Database migration

Applied `20261209100000_hf05_class_course_separation` (additive):

- `classes.class_code VARCHAR(100) NULL`, index and `(class_code, academic_period_id)` unique key.
- Backfilled numeric legacy `course_code` values into `class_code` only (authoritative evidence).
- Corrected centralized Course `cmx03k6sp00000hnwcr1lp9mg` from code `2292` to `6ADET`; Course ID
  preserved.
- Derived mapped-class Course Code/Title from the authoritative Course and recorded each change in
  `class.course_code_corrected` audit entries with previous values.
- Production migration count: **42 → 43**, no failures.

## 4. Legacy records

| Record                             | Result                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------- |
| Course `cmx03k6sp00000hnwcr1lp9mg` | `2292` → `6ADET` (ID, status, associations preserved)                     |
| Class `cmwyeyu5u000d01k92ubxp50g`  | `class_code=2292`, `course_code=6ADET`, title `6ADET`                     |
| Class `cmxcv2fbb007001pehncv51ru`  | `course_code=6ETHACKING`, title `Ethical Hacking`; no class code evidence |
| Audit records                      | 2 × `class.course_code_corrected` with previous values                    |

### Unresolved records (preserved, not guessed)

- 16 legacy classes have no authoritative scheduled Class Code (non-numeric legacy
  `course_code`); they remain visible with `Unassigned` Class Code for Administrator correction.
- 20 legacy classes remain unmapped to a centralized Course.
- The `6ADET` centralized Course retains the placeholder title `6ADET`; no authoritative official
  title was available, so it was not invented.
- Full list: `docs/evidence/hotfixes/HF-05/legacy-records.txt`.

## 5. Validation

| Gate                          | Result                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| Format / lint / typecheck     | Pass                                                                                            |
| Production build              | Pass                                                                                            |
| Unit tests                    | 1116 passed                                                                                     |
| Targeted integration tests    | 61 passed (classes, academic catalog, Course association, shared badges, lifecycle, enrollment) |
| Playwright HF-04 desktop      | 5 passed                                                                                        |
| Playwright HF-04 mobile       | 5 passed                                                                                        |
| GitHub Quality CI (`1386909`) | success — run `48176734170`                                                                     |
| Migration rehearsal           | Applied cleanly to a full production-data copy                                                  |

Targeted coverage included distinct Class/Course Codes, search by code/title, automatic title
population, multiple classes per Course, duplicate Class Code rejection in the academic period,
edit behavior, server-side Course validation, unauthorized unmapping rejection, legacy mapping,
listings, proposal Course selection, shared badge reuse, semester/trimester selection, archive/
restore/delete regression, credential fingerprint preservation and desktop/mobile rendering.

## 6. Production safety

| Item                   | Result                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Encrypted backup       | `backup-2026-12-08T22-40-26-391Z-7cb4cf57.enc`, 6,623,279 bytes                           |
| SHA-256                | `bece9aa9f8b5728591fd936ff8355d9712d9ab10040c775423284b788c651bd4`                        |
| Backup verification    | `verified: true`, 22 media entries                                                        |
| Isolated restore drill | `hau-soc-badging-drill` restored; all counts and fingerprints matched production baseline |
| Disk before/after      | 5.4 GB free (build cache and stale Trivy cache removed); above the 5 GiB backup gate      |
| Rollback images        | v1.2.0 web/worker/migrate preserved (`5833188` tags)                                      |
| Staging / ADCMS        | Not modified                                                                              |

### Fingerprints (before = after)

| Fingerprint                     | Value                              |
| ------------------------------- | ---------------------------------- |
| Issuances (signed + credential) | `adba25cadfe280351f298951d96370d5` |
| User credential hashes          | `88615b95f590f4abaadd8a38c452d4d5` |
| Enrollments                     | `789645cd51fad8822d00a5efb6e12a0b` |
| Class IDs                       | `eb1e46b8cf6036b8d4faafed7a7767da` |
| Badge definitions               | `1ce8e06682be2107b60f02d71f610cb1` |
| Badge versions                  | `5287a7b5192ea9e3efa06771e6012d82` |
| Signing key ID/status           | `cmw3a5v7k00000jmg13bywo4h:ACTIVE` |

No issuance, signature, verification identifier, enrollment, account credential or signing-key
identity was rewritten.

## 7. Production health

| Service                    | Result                                          |
| -------------------------- | ----------------------------------------------- |
| web                        | `v1.2.1-1386909`, healthy                       |
| worker                     | `v1.2.1-1386909`, healthy, fresh heartbeat      |
| database                   | MariaDB 11.8, healthy, schema 43                |
| signer                     | `v1.1.0-b73dfbd`, healthy, unchanged            |
| Public HTTPS `/api/health` | 200, readiness `ready`, backup agent `ready`    |
| Public credentials         | 2 verified, `DataIntegrityProof`, unchanged key |

## 8. Remaining advisories

1. `6ADET` centralized Course needs an authoritative official title from the Administrator.
2. 16 legacy Class Codes remain unresolved and 20 legacy classes remain unmapped; preserved.
3. Authenticated production UI owner acceptance remains pending because no approved production test
   credentials were available; local Playwright desktop/mobile checks passed.
4. Off-site backup replication is not configured (pre-existing).
5. Pre-existing Mailpit orphan and container/npm advisories are unchanged.
