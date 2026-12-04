import { execFile } from "node:child_process";
import { readFile, rm, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const webContainer = "hau-phase8-e2e-web";
const signerMetadataPath = ".playwright-e2e-signer.json";

/**
 * Playwright can force-kill the long-running webServer process before its own
 * signal handler runs. This teardown guarantees the disposable E2E web
 * container, signer metadata, and temporary signing/backup secrets never
 * outlive a test run.
 */
export default async function globalTeardown() {
  await run("docker", ["rm", "-f", webContainer]).catch(() => undefined);
  try {
    const metadata = JSON.parse(await readFile(signerMetadataPath, "utf8")) as {
      privateKeyPath?: string;
    };
    if (metadata.privateKeyPath) {
      await rm(dirname(metadata.privateKeyPath), { recursive: true, force: true }).catch(
        () => undefined,
      );
    }
  } catch {
    // Metadata is absent when setup failed before writing it.
  }
  await unlink(signerMetadataPath).catch(() => undefined);
}
