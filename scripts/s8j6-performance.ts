import { chromium } from "@playwright/test";
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}
function summary(values: number[], errors: number) {
  return {
    samples: values.length,
    medianMs: percentile(values, 50),
    p95Ms: percentile(values, 95),
    minMs: Math.min(...values),
    maxMs: Math.max(...values),
    errors,
    errorRate: values.length ? errors / (values.length + errors) : 0,
  };
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://127.0.0.1:3000/login");
await page.getByLabel("Institutional Email").fill("s8j4-admin@example.test");
await page.getByLabel("Password").fill("S8J4-Admin!2026");
await page.getByRole("button", { name: "Sign In Securely" }).click();
await page.waitForURL(/dashboard/);
const routes = [
  "/dashboard",
  "/classes",
  "/library",
  "/issued",
  "/monitoring",
  "/backups",
  "/students",
];
const results: Record<string, ReturnType<typeof summary>> = {};
for (const route of routes) {
  const values: number[] = [];
  let errors = 0;
  for (let i = 0; i < 5; i += 1) {
    const start = Date.now();
    const response = await page.goto(`http://127.0.0.1:3000${route}`, { waitUntil: "load" });
    const elapsed = Date.now() - start;
    if (!response || response.status() >= 400) errors += 1;
    else values.push(elapsed);
  }
  results[route] = summary(values, errors);
}
const concurrencyStart = Date.now();
const concurrency = await page.evaluate(async () => {
  const responses = await Promise.all(
    Array.from({ length: 25 }, () => fetch("/dashboard", { credentials: "same-origin" })),
  );
  return responses.map((response) => response.status);
});
const concurrencyMs = Date.now() - concurrencyStart;
const exportStart = Date.now();
const exportResponse = await page.request.get("http://127.0.0.1:3000/api/issued/export");
const exportMs = Date.now() - exportStart;
const monitoringStart = Date.now();
const monitoringResponse = await page.request.get(
  "http://127.0.0.1:3000/api/monitoring/export?format=csv",
);
const monitoringMs = Date.now() - monitoringStart;
const counts = execSync(
  `docker exec hau-soc-badging-db-1 sh -lc 'mariadb -N -B -uroot -p"$MARIADB_ROOT_PASSWORD" badging -e "SELECT COUNT(*) FROM students; SELECT COUNT(*) FROM class_students; SELECT COUNT(*) FROM badge_issuances;"'`,
)
  .toString()
  .trim()
  .split("\n");
const stats = execSync(
  "docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' hau-soc-badging-web-1 hau-soc-badging-worker-1 hau-soc-badging-db-1",
)
  .toString()
  .trim();
const backupStart = Date.now();
const backup = execSync(
  "curl -s -X POST -H 'Authorization: Bearer s8j-local-backup-agent-token-2026' -H 'Content-Type: application/json' http://127.0.0.1:3200/v1/backups",
).toString();
const backupMs = Date.now() - backupStart;
const artifact = (JSON.parse(backup) as { artifactName: string }).artifactName;
const verifyStart = Date.now();
const verify = execSync(
  `curl -s -X POST -H 'Authorization: Bearer s8j-local-backup-agent-token-2026' -H 'Content-Type: application/json' -d '{"artifactName":"${artifact}"}' http://127.0.0.1:3200/v1/verify`,
).toString();
const verifyMs = Date.now() - verifyStart;
writeFileSync(
  "docs/evidence/stage-8j/performance/benchmark.json",
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      environment: "local macOS Docker Desktop",
      dataset: {
        students: Number(counts[0]),
        enrollments: Number(counts[1]),
        issuances: Number(counts[2]),
      },
      routeLatency: results,
      concurrency: { users: 25, durationMs: concurrencyMs, statusCodes: concurrency },
      exports: {
        issuedCsvMs: exportMs,
        issuedStatus: exportResponse.status(),
        monitoringCsvMs: monitoringMs,
        monitoringStatus: monitoringResponse.status(),
      },
      backup: { durationMs: backupMs, verifyMs, artifact, verify: verify.trim() },
      containerStats: stats.split("\n"),
      notes: [
        "Route latency is Playwright navigation+load on local hardware, not production capacity.",
        "No 1,000/5,000/10,000 tier dataset was created; 1,050 students/1,023 enrollments were benchmarked.",
        "CPU/memory values are instantaneous Docker stats, not sustained profiles.",
      ],
    },
    null,
    2,
  ),
);
await browser.close();
console.log("benchmark captured");
