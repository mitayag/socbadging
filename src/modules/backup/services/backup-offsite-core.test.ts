import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  OffsiteError,
  readOffsiteArtifact,
  replicateOffsiteArtifact,
  resolveOffsiteDestination,
  verifyOffsiteHealth,
} from "../../../../scripts/backup-offsite";

const workspaces: string[] = [];

async function workspace() {
  const dir = await mkdtemp(join(tmpdir(), "offsite-core-test-"));
  workspaces.push(dir);
  return dir;
}

async function destinationFixture() {
  const base = await workspace();
  const root = join(base, "primary");
  const offsite = join(base, "offsite");
  await mkdir(root, { mode: 0o700 });
  await mkdir(offsite, { mode: 0o700 });
  return { base, root, offsite };
}

afterEach(async () => {
  while (workspaces.length) await rm(workspaces.pop()!, { recursive: true, force: true });
});

describe("off-site destination confinement", () => {
  it("accepts only an explicitly configured restricted directory", async () => {
    const { root, offsite } = await destinationFixture();
    const destination = await resolveOffsiteDestination(offsite, root);
    expect(destination).not.toBeNull();
    expect(destination?.path).toBe(await realpath(offsite));
  });

  it("rejects relative, traversal, symlink, overlapping, and permissive destinations", async () => {
    const { base, root, offsite } = await destinationFixture();
    await expect(resolveOffsiteDestination("relative/path", root)).rejects.toMatchObject({
      code: "OFFSITE_NOT_ABSOLUTE",
    });
    await expect(
      resolveOffsiteDestination(`${base}/offsite/../offsite`, root),
    ).rejects.toMatchObject({
      code: "OFFSITE_PATH_TRAVERSAL",
    });

    const link = join(base, "offsite-link");
    await symlink(offsite, link);
    await expect(resolveOffsiteDestination(link, root)).rejects.toMatchObject({
      code: "OFFSITE_SYMLINK",
    });

    const inside = join(root, "offsite-inside");
    await mkdir(inside, { mode: 0o700 });
    await expect(resolveOffsiteDestination(inside, root)).rejects.toMatchObject({
      code: "OFFSITE_OVERLAPS_BACKUP_ROOT",
    });

    await chmod(offsite, 0o755);
    await expect(resolveOffsiteDestination(offsite, root)).rejects.toMatchObject({
      code: "OFFSITE_PERMISSIONS",
    });
  });

  it("reports a missing destination as unavailable", async () => {
    const { base, root } = await destinationFixture();
    await expect(
      resolveOffsiteDestination(join(base, "missing-offsite"), root),
    ).rejects.toMatchObject({ code: "OFFSITE_UNAVAILABLE" });
  });

  it("checks write access and capacity before reporting readiness", async () => {
    const { root, offsite } = await destinationFixture();
    await expect(
      verifyOffsiteHealth({ configured: offsite, backupRoot: root, minimumFreeBytes: 1 }),
    ).resolves.toMatchObject({ status: "ready" });
    await expect(
      verifyOffsiteHealth({
        configured: offsite,
        backupRoot: root,
        minimumFreeBytes: Number.MAX_SAFE_INTEGER,
      }),
    ).rejects.toMatchObject({ code: "OFFSITE_INSUFFICIENT_STORAGE" });
  });
});

describe("off-site replication", () => {
  it("copies an encrypted artifact, verifies its checksum, records metadata, and retries safely", async () => {
    const { root, offsite } = await destinationFixture();
    const destination = (await resolveOffsiteDestination(offsite, root))!;
    const source = join(root, "backup-synthetic.enc");
    const content = Buffer.from("S8JGCM1\nsynthetic-encrypted-content");
    await writeFile(source, content, { mode: 0o600 });
    const checksum = createHash("sha256").update(content).digest("hex");

    const first = await replicateOffsiteArtifact({
      sourcePath: source,
      artifactName: "backup-synthetic.enc",
      destination,
      minimumFreeBytes: 1,
    });
    expect(first).toMatchObject({ status: "replicated", checksumSha256: checksum });
    expect((await readFile(join(offsite, "backup-synthetic.enc"))).equals(content)).toBe(true);
    expect((await lstat(join(offsite, "backup-synthetic.enc"))).mode & 0o777).toBe(0o600);
    expect(
      JSON.parse(await readFile(join(offsite, "backup-synthetic.enc.metadata.json"), "utf8")),
    ).toMatchObject({ checksumSha256: checksum, verification: "sha256-match" });

    const second = await replicateOffsiteArtifact({
      sourcePath: source,
      artifactName: "backup-synthetic.enc",
      destination,
      minimumFreeBytes: 1,
    });
    expect(second.status).toBe("already_replicated");
    await expect(
      readOffsiteArtifact({
        destination,
        artifactName: "backup-synthetic.enc",
        expectedChecksumSha256: checksum,
      }),
    ).resolves.toMatchObject({ checksumSha256: checksum });
  });

  it("does not overwrite an existing protected recovery point", async () => {
    const { root, offsite } = await destinationFixture();
    const destination = (await resolveOffsiteDestination(offsite, root))!;
    const source = join(root, "backup-protected.enc");
    await writeFile(source, "source", { mode: 0o600 });
    await writeFile(join(offsite, "backup-protected.enc"), "protected", { mode: 0o600 });

    await expect(
      replicateOffsiteArtifact({
        sourcePath: source,
        artifactName: "backup-protected.enc",
        destination,
        minimumFreeBytes: 1,
      }),
    ).rejects.toMatchObject({ code: "OFFSITE_RECOVERY_POINT_EXISTS" });
    expect(await readFile(join(offsite, "backup-protected.enc"), "utf8")).toBe("protected");
  });

  it("rejects a symlinked recovery point and cleans interrupted partials before retry", async () => {
    const { root, offsite } = await destinationFixture();
    const destination = (await resolveOffsiteDestination(offsite, root))!;
    const source = join(root, "backup-retry.enc");
    await writeFile(source, "source", { mode: 0o600 });
    const outside = join(root, "..", "outside-protected.enc");
    await writeFile(outside, "outside", { mode: 0o600 });
    await symlink(outside, join(offsite, "backup-retry.enc"));

    await expect(
      replicateOffsiteArtifact({
        sourcePath: source,
        artifactName: "backup-retry.enc",
        destination,
        minimumFreeBytes: 1,
      }),
    ).rejects.toBeInstanceOf(OffsiteError);
    expect(await readFile(outside, "utf8")).toBe("outside");
    await rm(join(offsite, "backup-retry.enc"));

    await writeFile(join(offsite, ".backup-retry.enc.interrupted.partial"), "incomplete");
    const retried = await replicateOffsiteArtifact({
      sourcePath: source,
      artifactName: "backup-retry.enc",
      destination,
      minimumFreeBytes: 1,
    });
    expect(retried.status).toBe("replicated");
    expect(
      await readFile(join(offsite, ".backup-retry.enc.interrupted.partial")).catch(() => null),
    ).toBeNull();
  });
});
