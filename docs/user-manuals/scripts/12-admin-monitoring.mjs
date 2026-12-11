import { PASSWORDS, DEMO, launch, login, goto, shot } from "./lib.mjs";

const { browser, page } = await launch();
await login(page, DEMO.admin.email, PASSWORDS.admin);
await goto(page, "/monitoring");
await shot(page, "administrator", "ADM-28-badge-issuance-monitoring", { fullPage: true });
await goto(page, "/issued");
await shot(page, "administrator", "ADM-29-issued-credentials", { fullPage: true });
await goto(page, "/audit-logs");
await shot(page, "administrator", "ADM-30-audit-logs-issuance", { fullPage: true });
await browser.close();
console.log("admin monitoring complete");
