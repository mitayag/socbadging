# HF-03 Legacy Academic Period Inventory and Mapping Matrix

Source: authorized local development database `badging` (loopback MariaDB, read-only) on
2026-12-08. This is a local finding, not a verified production inventory. The production
database was not accessed or modified.

## Inventory by original values

| Original academic year | Original term label   | Records | Proposed academic year | Proposed calendar | Proposed canonical term | Confidence | Resolution status                   |
| ---------------------- | --------------------- | ------: | ---------------------- | ----------------- | ----------------------- | ---------- | ----------------------------------- |
| 2026-2027              | First Semester        |      26 | 2026-2027              | SEMESTRAL         | 1st Semester            | High       | Auto-mappable                       |
| 2026-2027              | 1ST SEMESTER          |       1 | 2026-2027              | SEMESTRAL         | 1st Semester            | High       | Auto-mappable                       |
| 2026-2027              | First                 |       8 | 2026-2027              | —                 | —                       | Low        | Unresolved: ambiguous calendar/term |
| 2026-2027              | Automated             |       1 | 2026-2027              | —                 | —                       | Low        | Unresolved: purpose not verified    |
| 2026-2027              | Controlled Acceptance |       1 | 2026-2027              | —                 | —                       | Low        | Unresolved: purpose not verified    |

All 37 records have a canonical `2026-2027` academic year. No non-canonical year labels were
found in this local dataset.

## Migration behavior

The HF-03 migration backfills only unambiguous term labels. It preserves the original
`academic_year` and `term` text on every class and never deletes a class. It leaves
`academic_period_id` null for ambiguous labels so they remain displayed as legacy values.

Rehearsal result on an isolated pre-HF-03 database:

| Class  | Original term                   | Result                                 |
| ------ | ------------------------------- | -------------------------------------- |
| mig-01 | First Semester                  | 2026-2027 / SEMESTRAL / 1st Semester   |
| mig-02 | 1ST SEMESTER                    | 2026-2027 / SEMESTRAL / 1st Semester   |
| mig-03 | 1st Sem                         | 2026-2027 / SEMESTRAL / 1st Semester   |
| mig-04 | Second Semester                 | 2026-2027 / SEMESTRAL / 2nd Semester   |
| mig-05 | First Trimester                 | 2026-2027 / TRIMESTRAL / 1st Trimester |
| mig-06 | 3RD TRIMESTER                   | 2026-2027 / TRIMESTRAL / 3rd Trimester |
| mig-07 | First                           | Unresolved; original text preserved    |
| mig-08 | Automated                       | Unresolved; original text preserved    |
| mig-09 | Controlled Acceptance           | Unresolved; original text preserved    |
| mig-10 | 1st Semester (year `2026-2028`) | Unresolved; invalid year not imported  |

No current academic period was designated by the migration. No class, enrollment, badge,
credential, signature, identifier or account was rewritten.

## Correcting unresolved records later

An authorized Faculty owner can open the class edit dialog, uncheck **Keep the existing legacy
academic period**, and explicitly choose the academic year, calendar and term. The server then
resolves and stores the authoritative period. Administrators can review unresolved classes
through ordinary class inspection and should resolve them only with authoritative institutional
context. Do not bulk-guess ambiguous labels such as `First`, `Automated` or
`Controlled Acceptance`.
