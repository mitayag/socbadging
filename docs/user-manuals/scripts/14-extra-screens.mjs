import { BASE, PASSWORDS, DEMO, launch, login, goto, shot, saveJson } from "./lib.mjs";

const { browser, page } = await launch();

// Public revoked credential
const anon = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const pub = await anon.newPage();
await pub.goto(`${BASE}/credentials/LkzWC33MFs0lcubt3uM9tFfxMwdcOafa`, { waitUntil: "networkidle" });
await pub.waitForTimeout(600);
await shot(pub, "student", "STU-11-public-revoked", { fullPage: true });
await anon.close();

// Student login and recovery
await goto(page, "/student/login");
await shot(page, "student", "STU-12-student-login");
await goto(page, "/student/recover");
await shot(page, "student", "STU-13-recover-access");

// Faculty class settings / archived
await login(page, DEMO.faculty.email, PASSWORDS.faculty);
const classState = JSON.parse((await import("node:fs")).readFileSync("docs/user-manuals/scripts/.state/faculty-class.json", "utf8"));
const classId = new URL(classState.classUrl).pathname.split("/")[2];
await goto(page, `/classes/${classId}/settings`);
await shot(page, "faculty", "FAC-31-class-settings", { fullPage: true });
await goto(page, "/classes/archived");
await shot(page, "faculty", "FAC-32-archived-classes");

// Admin classes, library detail, faculty support
await login(page, DEMO.admin.email, PASSWORDS.admin);
await goto(page, "/classes");
await shot(page, "administrator", "ADM-31-classes", { fullPage: true });
const proposal = JSON.parse((await import("node:fs")).readFileSync("docs/user-manuals/scripts/.state/faculty-proposal.json", "utf8"));
await goto(page, `/library/${proposal.definitionId}`);
await shot(page, "administrator", "ADM-32-badge-definition", { fullPage: true });
await goto(page, "/faculty-support");
await shot(page, "administrator", "ADM-33-faculty-support", { fullPage: true });

saveJson("scripts/.state/extra-screens.json", { revokedPublicId: "LkzWC33MFs0lcubt3uM9tFfxMwdcOafa" });
await browser.close();
console.log("extra screens complete");
