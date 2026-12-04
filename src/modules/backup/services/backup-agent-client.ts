import "server-only";

export type BackupAgentReadiness = {
  status: "ready" | "not_ready" | "misconfigured" | "unavailable" | "unconfigured";
  reachable: boolean;
  checks?: {
    configuration: "ready" | "failed";
    dependencies: "ready" | "failed";
    storage: "ready" | "failed";
    offsite: "ready" | "failed" | "not_configured";
  };
};

function agentConfig(environment: NodeJS.ProcessEnv = process.env) {
  const token = environment.BACKUP_AGENT_TOKEN?.trim();
  if (!token) return null;
  return {
    url: (environment.BACKUP_AGENT_URL ?? "http://127.0.0.1:3200").replace(/\/$/, ""),
    token,
  };
}

function timeout(value: string | undefined, fallback: number, maximum: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(maximum, Math.max(1000, Math.trunc(parsed)));
}

export async function backupAgentRequest(
  path: string,
  init: RequestInit = {},
  environment: NodeJS.ProcessEnv = process.env,
): Promise<Response> {
  const config = agentConfig(environment);
  if (!config) throw new Error("Backup agent is not configured.");
  const response = await fetch(`${config.url}${path}`, {
    ...init,
    signal: AbortSignal.timeout(
      timeout(environment.BACKUP_AGENT_OPERATION_TIMEOUT_MS, 15 * 60_000, 60 * 60_000),
    ),
    headers: {
      authorization: `Bearer ${config.token}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Backup agent operation failed.");
  }
  return response;
}

export async function getBackupAgentReadiness(
  environment: NodeJS.ProcessEnv = process.env,
): Promise<BackupAgentReadiness> {
  const config = agentConfig(environment);
  if (!config) return { status: "unconfigured", reachable: false };
  let response: Response;
  try {
    response = await fetch(`${config.url}/v1/health`, {
      signal: AbortSignal.timeout(
        timeout(environment.BACKUP_AGENT_HEALTH_TIMEOUT_MS, 5000, 60_000),
      ),
      headers: { authorization: `Bearer ${config.token}` },
      cache: "no-store",
    });
  } catch {
    return { status: "unavailable", reachable: false };
  }
  if (response.status === 401 || response.status === 403) {
    return { status: "misconfigured", reachable: true };
  }
  const body = (await response.json().catch(() => null)) as
    (Partial<BackupAgentReadiness> & { readiness?: string }) | null;
  if (!body || (body.status !== "ready" && body.status !== "not_ready")) {
    return { status: "misconfigured", reachable: true };
  }
  if (response.ok && body.status === "ready") {
    return { status: "ready", reachable: true, ...(body.checks ? { checks: body.checks } : {}) };
  }
  if (!response.ok && body.status === "not_ready") {
    return {
      status: "not_ready",
      reachable: true,
      ...(body.checks ? { checks: body.checks } : {}),
    };
  }
  return { status: "misconfigured", reachable: true };
}
