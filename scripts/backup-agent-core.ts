import { timingSafeEqual } from "node:crypto";

export const backupArtifactPattern = /^[A-Za-z0-9_.-]+\.enc$/;
const projectPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/;

export function isBackupAgentAuthorized(
  authorizationHeader: string | undefined,
  token: string,
): boolean {
  if (!token || !authorizationHeader) return false;
  const presented = Buffer.from(authorizationHeader);
  const expected = Buffer.from(`Bearer ${token}`);
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

export function assertBackupProjectName(value: string, variableName: string): void {
  if (!projectPattern.test(value)) {
    throw new Error(`${variableName} must be a restricted Compose project name`);
  }
}

export function backupAgentPort(value: string | undefined): number {
  const port = Number(value ?? 3200);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("BACKUP_AGENT_PORT must be a valid TCP port");
  }
  return port;
}

export function backupAgentPositiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error("Backup agent numeric configuration must be a positive integer");
  }
  return parsed;
}
