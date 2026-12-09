# HF-07 evidence

| File                       | Purpose                                                       |
| -------------------------- | ------------------------------------------------------------- |
| `test-results.txt`         | Local static, unit, integration and Playwright results        |
| `editor-desktop.png`       | Desktop editor with active formatting indicators              |
| `editor-mobile.png`        | Mobile editor with wrapped toolbar                            |
| `toolbar-desktop.png`      | Desktop toolbar, preview and table controls                   |
| `toolbar-mobile.png`       | Mobile toolbar without horizontal overflow                    |
| `approved-desktop.png`     | Formatted content after approval                              |
| `approved-mobile.png`      | Mobile formatted content after approval                       |
| `preflight.txt`            | Production version, images, health and disk before deployment |
| `backup.json`              | Encrypted production backup metadata and checksum             |
| `verify.json`              | Backup verification result                                    |
| `baseline-inventory.txt`   | Pre-deployment record counts and integrity fingerprints       |
| `drill-inventory.txt`      | Isolated restore drill counts and fingerprints                |
| `postdeploy-inventory.txt` | Post-deployment counts and fingerprints                       |
| `public-smoke.txt`         | Public HTTPS, health, login and credential verification       |

All values are sanitized. No secrets, session tokens or private keys are stored here.
