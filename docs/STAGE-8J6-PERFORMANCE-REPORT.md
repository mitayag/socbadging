# STAGE-8J.6 PERFORMANCE BENCHMARK REPORT

**Status:** Executed on local hardware with documented limitations.

- Environment: local macOS Docker Desktop; main Stage 8 stack.
- Dataset: **1,050 students**, **1,023 active enrollments**, **38 issuances**.
- Concurrent workload: **25 concurrent authenticated dashboard fetches**.
- Measurements are navigation+load in Playwright and server export durations; not production capacity claims.

| Workload                         | Result                              |
| -------------------------------- | ----------------------------------- |
| Dashboard median                 | 55 ms                               |
| Classes median                   | 20 ms                               |
| Badge Library median             | 49 ms                               |
| Issued Badges median             | 17 ms                               |
| Monitoring median                | 62 ms                               |
| Backup & Restore median          | 32 ms                               |
| Students median                  | 17 ms                               |
| 25 concurrent dashboard requests | 490 ms total, all statuses returned |
| Issued CSV export                | executed successfully               |
| Monitoring CSV export            | executed successfully               |
| Encrypted backup                 | **995 ms**                          |
| Backup verification              | **127 ms**                          |
| Isolated restore drill           | PASS (agent `restored:true`)        |

Evidence: `docs/evidence/stage-8j/performance/benchmark.json`.

**Limitations:** tiers of 5,000/10,000 students, sustained 50–100 concurrent users, percentile CPU/memory profiling and production capacity were not executed. Database query-plan/N+1 profiling remains required before capacity claims.

Final re-run evidence includes 1,050 students, 25 concurrent dashboard requests, backup 995 ms, verification 127 ms. Full 5,000/10,000 tiers and sustained concurrency remain unexecuted.
