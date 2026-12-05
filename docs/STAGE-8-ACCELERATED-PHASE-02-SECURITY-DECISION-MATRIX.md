# STAGE 8 ACCELERATED PHASE 2 — SECURITY DECISION MATRIX

**Release target:** v1.1.0  
**Date:** 5 December 2026  
**Baseline:** `ad3e24c`  
**Scope:** 17 residual container findings from the Phase 1 four-image scan  
**Status:** OWNER DECISIONS PENDING — no row is approved by silence

This matrix is the Phase 2 decision package for the findings recorded in
`docs/STAGE-8-CONTAINER-RISK-DECISION-REGISTER.md`. It adds runtime-exposure
analysis and compensating controls; it does not grant an exception. The owner
must record one decision per row using the required format in the register.

## Runtime evidence

- `docs/evidence/stage-8j/accelerated-phase-02/runtime-hardening.txt`
- `docs/evidence/stage-8j/accelerated-phase-01/final-trivy-{web,worker,signer,migrate}.json`
- `docs/evidence/stage-8j/accelerated-phase-01/final-summary.json`
- `docs/evidence/stage-8j/accelerated-phase-01/npm-audit-final.json`

Key facts:

- web, worker, and signer run as non-root (`nextjs`/`appuser`, UID 1001);
- no container is privileged, no container adds capabilities, and the signer
  has a read-only root filesystem;
- the effective capability set for each service is empty;
- the bounding set is `0x00000000a80425fb` and **does not include
  `CAP_SYS_ADMIN`**, `CAP_DAC_READ_SEARCH`, `CAP_NET_ADMIN`, or
  `CAP_SYS_MODULE`;
- `NoNewPrivs` is currently `0`; `no-new-privileges` is not configured;
- `/usr/bin/mount` is setuid root, but `/etc/fstab` is unconfigured and the
  container lacks `CAP_SYS_ADMIN`;
- Node reports bundled zlib `1.3.1-e00f703`, has no `libz`/MiniZip linkage, and
  no MiniZip files exist in the image;
- `/bin/gzip` is linked only to libc, not libz; it is used only by the
  admin-only backup agent's `tar -z` path;
- `/bin/tar` links `libacl.so.1`; backup extraction is admin-only, encrypted,
  authenticated, non-root, size-limited, and rejects symlink/hardlink entries.

## Decision matrix

| #   | CVE            | Package          | Severity | Runtime exposure                                                                                                                               | Compensating controls                                                                                                                                          | Recommendation                                                                                                          | Blocking status                                                                     | Re-evaluation trigger                                                 |
| --- | -------------- | ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | CVE-2026-53613 | bsdutils         | HIGH     | Utility binary not invoked by the app; `mount` is setuid but lacks `CAP_SYS_ADMIN`; no user-controlled exec or mount path.                     | Non-root service; empty effective caps; `CAP_SYS_ADMIN` absent; no shell endpoint; read-only signer. Add `no-new-privileges` and `cap_drop: ALL` in hardening. | Time-limited exception candidate; remove unnecessary setuid bits or add `no-new-privileges` before production.          | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 2   | CVE-2026-41992 | gzip             | HIGH     | `/bin/gzip` present; invoked only by admin-only backup agent `tar -czf/-xzf`; no public compression path.                                      | Admin-only + agent token; AES-256-GCM artifact; non-root; archive size/entry validation; no public upload to agent.                                            | Time-limited exception candidate; add archive flags (`--no-acls`, `--no-xattrs`, `--no-selinux`) and monitor agent use. | Not a technical blocker if owner approves; release blocked until decision recorded. | Backup archive path change or gzip/base-image fix.                    |
| 3   | CVE-2026-54369 | libacl1          | HIGH     | `/bin/tar` links libacl; reached only through admin-only encrypted backup extraction; symlink/hardlink entries are rejected before extraction. | Admin-only + agent token; non-root; archive type/entry validation; no public archive path; GCM authentication before archive handling.                         | Time-limited exception candidate; add `--no-acls/--no-xattrs` and retain strict archive validation.                     | Not a technical blocker if owner approves; release blocked until decision recorded. | Archive handling change or libacl/base-image fix.                     |
| 4   | CVE-2026-53613 | libblkid1        | HIGH     | Not linked by Node and not used by web, worker, signer, or backup paths.                                                                       | Non-root; no added caps; no device-probing code path.                                                                                                          | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 5   | CVE-2026-53613 | libmount1        | HIGH     | Not linked by Node; no mount operation is performed by the app; setuid `mount` cannot use `CAP_SYS_ADMIN`.                                     | `CAP_SYS_ADMIN` absent; empty effective caps; unconfigured fstab.                                                                                              | Time-limited exception candidate; remove setuid `mount` or add `no-new-privileges` before production.                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 6   | CVE-2026-53613 | libsmartcols1    | HIGH     | Not linked by Node and not used by any service path.                                                                                           | Non-root; no added caps; no table-formatting CLI path.                                                                                                         | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 7   | CVE-2026-16742 | libsystemd0      | HIGH     | Not linked by Node; no systemd/journald in the container; app does not invoke systemd APIs.                                                    | Non-root; no added caps; no systemd control path.                                                                                                              | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or systemd fix.                                    |
| 8   | CVE-2025-69720 | libtinfo6        | HIGH     | Not linked by Node; no interactive terminal or ncurses UI in service paths.                                                                    | Non-root; no added caps; no TTY-dependent service path.                                                                                                        | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or ncurses fix.                                    |
| 9   | CVE-2026-16742 | libudev1         | HIGH     | Not linked by Node; no udev/device-management path in the services.                                                                            | Non-root; no added caps; no device-management code path.                                                                                                       | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or systemd fix.                                    |
| 10  | CVE-2026-53613 | libuuid1         | HIGH     | Not linked by Node and not used by the app; no UUID CLI path.                                                                                  | Non-root; no added caps.                                                                                                                                       | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 11  | CVE-2026-53613 | mount            | HIGH     | Setuid binary present; no `CAP_SYS_ADMIN`; no user-controlled mount call; fstab unconfigured.                                                  | Empty effective caps; `CAP_SYS_ADMIN` absent; non-root services; no shell endpoint.                                                                            | Time-limited exception candidate; remove setuid bit or add `no-new-privileges` before production.                       | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 12  | CVE-2025-69720 | ncurses-base     | HIGH     | Data/terminfo package only; not linked by Node and not used by service paths.                                                                  | Non-root; no TTY-dependent service path.                                                                                                                       | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or ncurses fix.                                    |
| 13  | CVE-2025-69720 | ncurses-bin      | HIGH     | Terminal utilities not invoked by the app; no interactive shell service.                                                                       | Non-root; no TTY-dependent service path.                                                                                                                       | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or ncurses fix.                                    |
| 14  | CVE-2026-9538  | perl-base        | HIGH     | Perl runtime not invoked by Node service paths; present for Debian packaging/maintainer scripts.                                               | Non-root; no user-controlled Perl execution path.                                                                                                              | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or Perl fix.                                       |
| 15  | CVE-2026-53613 | util-linux       | HIGH     | Core utilities not invoked by the app; setuid `mount` lacks `CAP_SYS_ADMIN`; no user-controlled CLI execution.                                 | Non-root; empty effective caps; `CAP_SYS_ADMIN` absent; no shell endpoint.                                                                                     | Time-limited exception candidate; remove setuid bits or add `no-new-privileges` before production.                      | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 16  | CVE-2026-53613 | util-linux-extra | HIGH     | Extra utilities not invoked by the app; no user-controlled CLI execution.                                                                      | Non-root; no added caps; no shell endpoint.                                                                                                                    | Time-limited exception candidate; rebuild when fixed.                                                                   | Not a technical blocker if owner approves; release blocked until decision recorded. | Base-image rebuild or util-linux fix.                                 |
| 17  | CVE-2023-45853 | zlib1g           | CRITICAL | MiniZip-only issue. No MiniZip package/files; Node uses bundled zlib 1.3.1; Node not linked to system libz; PID 1 maps no libz.                | No MiniZip path; no system-libz linkage; no archive API exposed to unauthenticated users; non-root services.                                                   | **SECURITY CONFIRMATION REQUIRED** for runtime-not-applicable; then time-limited exception. Do not treat as approved.   | **Blocking until security confirmation and owner decision are recorded.**           | Runtime/base-image change, Node zlib change, or MiniZip introduction. |

## Owner response required

For each row, record one of:

- `REMEDIATE BEFORE RELEASE`;
- `EXCEPTION APPROVED UNTIL <date>` with the compensating-control basis; or
- `RELEASE BLOCKED`.

Row 17 additionally requires explicit security confirmation that the
MiniZip-only analysis is correct for the shipped runtime. A single blanket
statement covering all rows is not sufficient.

## Recommended pre-production hardening

These are defense-in-depth changes, not Phase 2 validation results:

1. Add `security_opt: ["no-new-privileges:true"]` to web, worker, and signer.
2. Add `cap_drop: ["ALL"]` and re-add only capabilities actually required.
3. Remove setuid bits from unused utilities or use a distroless/minimal runtime.
4. Add `--no-acls`, `--no-xattrs`, and `--no-selinux` to backup `tar` extraction.
5. Rebuild all four images and rescan after any base-image or dependency change.
