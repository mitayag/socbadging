# HF-05 — Production Evidence

Sanitized evidence for v1.2.1. No passwords, tokens, private keys or unnecessary personal data.

| File                           | Purpose                                                            |
| ------------------------------ | ------------------------------------------------------------------ |
| `baseline-inventory.txt`       | Pre-deployment counts and integrity fingerprints                   |
| `post-migration-inventory.txt` | Counts, fingerprints and Class Code reconciliation after migration |
| `drill-inventory.txt`          | Isolated restore drill counts/fingerprints                         |
| `legacy-records.txt`           | Corrected and unresolved legacy class/course records               |
| `backup.json`                  | Encrypted backup identity, checksum and size                       |
| `verify.json`                  | Backup-agent verification (`verified: true`, 22 media entries)     |
| `migrate.log`                  | Prisma migration application log                                   |
| `preflight-and-services.txt`   | Host, disk, services, images, health and migration timestamps      |
| `public-smoke.txt`             | Public health, auth redirects and credential proof type            |
| `edit-class-course-*.png`      | Desktop/mobile Edit Class layout evidence                          |
| `search-by-code-desktop.png`   | Searchable Course Code evidence                                    |
| `search-no-results-mobile.png` | Mobile Course-not-found guidance evidence                          |

The isolated restore drill restored the fresh encrypted backup into `hau-soc-badging-drill`.
All counts and fingerprints matched the production baseline exactly. Historical credential,
account, enrollment, class ID, badge definition, badge version and signing-key fingerprints were
unchanged after the migration.
