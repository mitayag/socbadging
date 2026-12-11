import { PASSWORDS, DEMO, launch, login, goto, shot } from "./lib.mjs";

const { browser, page } = await launch();
await login(page, DEMO.faculty.email, PASSWORDS.faculty);
await goto(page, "/monitoring");
await shot(page, "faculty", "FAC-29-badge-issuance-monitoring", { fullPage: true });
await goto(page, "/issued");
await shot(page, "faculty", "FAC-30-all-issued-badges", { fullPage: true });
await browser.close();
console.log("faculty monitoring complete");
