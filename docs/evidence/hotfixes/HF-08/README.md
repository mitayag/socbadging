# HF-08 evidence

| File                       | Purpose                                                         |
| -------------------------- | --------------------------------------------------------------- |
| `test-results.txt`         | Local static, unit, integration and Playwright results          |
| `before-editor-lists-*`    | Pre-fix editor: list markup present, markers hidden             |
| `editor-lists-*`           | Post-fix editor: visible bullets, numbering, nested indentation |
| `preview-lists-*`          | Post-fix Preview markers                                        |
| `library-lists-*`          | Saved badge rendered from the Badge Library                     |
| `public-lists-*`           | Synthetic public credential rendering                           |
| `backup.json`              | Encrypted production backup metadata and checksum               |
| `verify.json`              | Backup verification result                                      |
| `baseline-inventory.txt`   | Pre-deployment record counts and integrity fingerprints         |
| `drill-inventory.txt`      | Isolated restore drill counts and fingerprints                  |
| `postdeploy-inventory.txt` | Post-deployment counts and fingerprints                         |
| `public-smoke.txt`         | Sanitized public production smoke results                       |

No secrets, session tokens, private keys or recipient PII are stored here.
