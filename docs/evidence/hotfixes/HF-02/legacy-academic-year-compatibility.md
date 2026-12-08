# HF-02 Legacy Academic Year Compatibility Findings

Source: authorized local development database `badging` on loopback MariaDB
(`127.0.0.1:3307`), read-only queries on 2026-12-08. The production database was not
accessed or modified.

## Academic year values

| Check                                          | Result           |
| ---------------------------------------------- | ---------------- |
| Class rows sampled                             | 37               |
| Distinct `academic_year` values                | `2026-2027` only |
| Canonical `YYYY-YYYY` shape                    | 37 / 37          |
| Surrounding whitespace                         | 0                |
| Hyphen-only canonical separator                | 37 / 37          |
| En dash (`–`) or em dash (`—`) values          | 0                |
| Incomplete, reversed, or nonconsecutive values | 0                |
| Class status archive count                     | 0                |

No ambiguous academic year values were found. The HF-02 parser therefore accepts every
sampled value as canonical and would deterministically normalize separator or whitespace
variants if they appear.

The sampled local `badging` dataset predates the pending HF-01 soft-delete migration, so
`deleted_at` was not available there. HF-01 and HF-02 migrations were rehearsed and tested
only against isolated databases (`badging_hf02_test`, `badging_hf02_e2e`).

## Academic term values (context for HF-03)

Distinct term strings observed in the same dataset:

- `First Semester`
- `First`
- `1ST SEMESTER`
- `Automated`
- `Controlled Acceptance`

Non-standard or shorthand term strings exist. HF-02 intentionally preserves term values and
does not introduce a semester-only restriction; graduate trimester values such as
`1st Trimester` are accepted and preserved in HF-02 tests.

## HF-03 recommendation

- Do not bulk rewrite historical class records.
- Keep deterministic academic year separator/whitespace normalization on edit.
- Treat the non-standard term strings above as legacy values and map them only through an
  explicit approved term catalog or a reviewed migration; do not guess their meaning.
- Introduce the centralized Academic Year and Academic Term controls in HF-03, reusing
  `src/modules/classes/academic-year.ts`.
