# STAGE-8J.8 FINAL SECURITY DISPOSITION

- Production npm audit: **0 vulnerabilities** after tested `effect@3.22.1` override.
- Final Trivy scans (four images): **2 Critical / 59 High each**; **61 unique Critical/High findings** after deduplication.
- Critical findings: Debian zlib/MiniZip `CVE-2023-45853` (no libz linkage/app MiniZip use; no base fix) and Next-vendored Windows-only `cross-spawn` (Linux runtime; no batch execution path).
- High findings are predominantly Debian base-OS packages; worker/signer are non-root; web has no Docker socket/shell; no user-controlled OS command path found.
- Container risk is **not blanket-accepted**; owner decision is required for base-image policy and residual OS findings.
- Evidence: `docs/evidence/stage-8j/security/final4-container-scan-summary.json`, `final4-trivy-*.json.gz`, `advisory-applicability-matrix.json`, `runtime-applicability.txt`.
