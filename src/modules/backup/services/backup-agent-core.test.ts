import { describe, expect, it } from "vitest";

import {
  assertBackupProjectName,
  backupAgentPort,
  backupAgentPositiveInteger,
  backupArtifactPattern,
  isBackupAgentAuthorized,
} from "../../../../scripts/backup-agent-core";

describe("backup agent core", () => {
  it("requires an exact bearer token without leaking comparison details", () => {
    const token = "synthetic-token-that-is-long-enough-for-production";
    expect(isBackupAgentAuthorized(`Bearer ${token}`, token)).toBe(true);
    expect(isBackupAgentAuthorized("Bearer wrong", token)).toBe(false);
    expect(isBackupAgentAuthorized(`Bearer ${token}x`, token)).toBe(false);
    expect(isBackupAgentAuthorized(undefined, token)).toBe(false);
    expect(isBackupAgentAuthorized(`Bearer ${token}`, "")).toBe(false);
  });

  it("accepts only restricted Compose project names", () => {
    expect(() => assertBackupProjectName("hau-soc-badging-prod", "BACKUP_PROJECT")).not.toThrow();
    for (const value of ["", "../production", "project;rm", "project name", "-leading"]) {
      expect(() => assertBackupProjectName(value, "BACKUP_PROJECT")).toThrow();
    }
  });

  it("validates ports, positive limits and artifact identifiers", () => {
    expect(backupAgentPort("3200")).toBe(3200);
    expect(() => backupAgentPort("0")).toThrow();
    expect(() => backupAgentPort("not-a-port")).toThrow();
    expect(backupAgentPositiveInteger(undefined, 1024)).toBe(1024);
    expect(backupAgentPositiveInteger("2048", 1024)).toBe(2048);
    expect(() => backupAgentPositiveInteger("0", 1024)).toThrow();
    expect(backupArtifactPattern.test("backup-2026-12-04.enc")).toBe(true);
    expect(backupArtifactPattern.test("../backup.enc")).toBe(false);
    expect(backupArtifactPattern.test("backup.sql")).toBe(false);
  });
});
