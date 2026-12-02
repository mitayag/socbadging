import { chromium } from "@playwright/test";
import { randomUUID } from "node:crypto";

const email = `s8j5a-ui-${randomUUID().slice(0, 8)}@example.test`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto("http://127.0.0.1:3000/login");
await page.getByLabel("Institutional Email").fill("s8j4-admin@example.test");
await page.getByLabel("Password").fill("S8J4-Admin!2026");
await page.getByRole("button", { name: "Sign In Securely" }).click();
await page.waitForURL(/dashboard/);
await page.goto("http://127.0.0.1:3000/faculty");
const create = page.locator("details", { hasText: "Create Faculty Account" });
await create.locator("summary").click();
await create.getByLabel("Full Name").fill("S8J5A UI Faculty");
await create.getByLabel("Email").fill(email);
await create.getByLabel("Employee ID").fill(`S8J5A-UI-${randomUUID().slice(0, 5)}`);
await create.getByLabel("Temporary Password").fill("Temporary-Faculty!2026");
await create.getByLabel("Delegation Scope").selectOption("OWN");
await create.getByRole("button", { name: "Create Faculty" }).click();
await page.getByText("Faculty account created successfully.").waitFor();
await page.screenshot({
  path: "docs/evidence/stage-8j/faculty-lifecycle/faculty-management-status.png",
  fullPage: true,
});
const row = page.getByRole("row", { name: new RegExp(email) });
await row.getByRole("link", { name: "Access" }).click();
await page.getByRole("heading", { name: "S8J5A UI Faculty" }).waitFor();
await page.screenshot({
  path: "docs/evidence/stage-8j/faculty-lifecycle/faculty-access-history.png",
  fullPage: true,
});
await page.getByLabel("Administrative Reason").fill("Synthetic suspension for local evidence");
await page.getByRole("button", { name: "Suspend Account" }).click();
await page.getByText("suspended", { exact: false }).first().waitFor();
await page.screenshot({
  path: "docs/evidence/stage-8j/faculty-lifecycle/faculty-suspended.png",
  fullPage: true,
});
const loginPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await loginPage.goto("http://127.0.0.1:3000/login");
await loginPage.getByLabel("Institutional Email").fill(email);
await loginPage.getByLabel("Password").fill("Temporary-Faculty!2026");
await loginPage.getByRole("button", { name: "Sign In Securely" }).click();
await loginPage.locator(".auth-error").waitFor();
await loginPage.screenshot({
  path: "docs/evidence/stage-8j/faculty-lifecycle/suspended-login-denied.png",
  fullPage: true,
});
await browser.close();
console.log(email);
