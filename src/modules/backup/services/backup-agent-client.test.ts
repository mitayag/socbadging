import { afterEach, describe, expect, it, vi } from "vitest";

import { backupAgentRequest, getBackupAgentReadiness } from "./backup-agent-client";

const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  BACKUP_AGENT_URL: "http://agent.internal:3200",
  BACKUP_AGENT_TOKEN: "synthetic-agent-token",
  BACKUP_AGENT_HEALTH_TIMEOUT_MS: "5000",
};
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);

afterEach(() => {
  fetchMock.mockReset();
});

describe("backup agent client", () => {
  it("does not send a request when authentication is not configured", async () => {
    await expect(getBackupAgentReadiness({ NODE_ENV: "test" })).resolves.toEqual({
      status: "unconfigured",
      reachable: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports ready, not-ready and authentication-misconfigured agents", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "ready", checks: { storage: "ready" } }), {
        status: 200,
      }),
    );
    await expect(getBackupAgentReadiness(environment)).resolves.toMatchObject({
      status: "ready",
      reachable: true,
      checks: { storage: "ready" },
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "not_ready" }), { status: 503 }),
    );
    await expect(getBackupAgentReadiness(environment)).resolves.toEqual({
      status: "not_ready",
      reachable: true,
    });

    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await expect(getBackupAgentReadiness(environment)).resolves.toEqual({
      status: "misconfigured",
      reachable: true,
    });
  });

  it("reports an unexpected health response as misconfigured instead of not-ready", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Not found" }), { status: 404 }),
    );
    await expect(getBackupAgentReadiness(environment)).resolves.toEqual({
      status: "misconfigured",
      reachable: true,
    });

    fetchMock.mockResolvedValueOnce(new Response("not-json", { status: 200 }));
    await expect(getBackupAgentReadiness(environment)).resolves.toEqual({
      status: "misconfigured",
      reachable: true,
    });
  });

  it("reports an unreachable agent without exposing configuration", async () => {
    fetchMock.mockRejectedValue(new Error("connection refused with secret token"));
    const health = await getBackupAgentReadiness(environment);
    expect(health).toEqual({ status: "unavailable", reachable: false });
    expect(JSON.stringify(health)).not.toContain("secret");
  });

  it("uses authenticated requests with bounded operation timeouts", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await backupAgentRequest("/v1/backups", { method: "POST", body: "{}" }, environment);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://agent.internal:3200/v1/backups",
      expect.objectContaining({
        method: "POST",
        signal: expect.any(AbortSignal),
        headers: expect.objectContaining({ authorization: "Bearer synthetic-agent-token" }),
      }),
    );
  });

  it("returns only the agent's safe error message", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "Insufficient backup storage capacity" }), {
        status: 500,
      }),
    );
    await expect(
      backupAgentRequest("/v1/backups", { method: "POST" }, environment),
    ).rejects.toThrow("Insufficient backup storage capacity");
  });
});
