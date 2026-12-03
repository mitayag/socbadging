import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://127.0.0.1:3000/login");
await page.getByLabel("Institutional Email").fill("s8j4-admin@example.test");
await page.getByLabel("Password").fill("S8J4-Admin!2026");
await page.getByRole("button", { name: "Sign In Securely" }).click();
await page.waitForURL(/dashboard/);
const routes = ["/dashboard", "/faculty", "/classes", "/issued", "/monitoring", "/backups"];
const results: Array<Record<string, unknown>> = [];
for (const route of routes) {
  await page.goto(`http://127.0.0.1:3000${route}`, { waitUntil: "load" });
  for (const zoom of [0.8, 1, 1.25, 1.5, 2]) {
    await page.evaluate((value) => {
      document.body.style.zoom = String(value);
    }, zoom);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    results.push({ route, zoomPercent: Math.round(zoom * 100), overflow });
  }
}
writeFileSync(
  "docs/evidence/stage-8j/accessibility/zoom-reflow.json",
  JSON.stringify(
    {
      mechanism: "CSS body zoom (layout reflow equivalent); not native browser zoom",
      results,
      screenReader: "Not executed; manual acceptance checklist required",
    },
    null,
    2,
  ),
);
await browser.close();
console.log("zoom captured", results.filter((r) => r.overflow).length);
