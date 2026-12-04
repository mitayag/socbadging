import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getBackupAgentReadiness } from "@/modules/backup/services/backup-agent-client";
import { getBackupNotificationSettings } from "@/modules/backup/services/backup-notification-settings-service";
import { getBackupSchedule, listBackups } from "@/modules/backup/services/backup-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

import {
  createBackupAction,
  deleteBackupAction,
  drillBackupAction,
  importBackupAction,
  notificationSettingsAction,
  requestBackupDownloadAction,
  scheduleBackupAction,
  signingKeyBackupAction,
  verifyBackupAction,
} from "./actions";

export const dynamic = "force-dynamic";

function agentHealthMessage(health: Awaited<ReturnType<typeof getBackupAgentReadiness>>) {
  switch (health.status) {
    case "ready":
      return "The backup agent is reachable and ready to execute encrypted backups.";
    case "not_ready":
      return "The backup agent is reachable but not ready. Review its storage and runtime checks.";
    case "misconfigured":
      return "The backup agent is reachable, but its authentication or configuration is invalid.";
    case "unavailable":
      return "The backup agent is unavailable. Existing backups remain preserved; new operations will fail.";
    case "unconfigured":
      return "Backup agent connectivity is not configured for this application environment.";
  }
}

export default async function BackupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const query = await searchParams;
  let backups;
  let schedule;
  let notificationSettings;
  let agentHealth;
  try {
    [backups, schedule, notificationSettings, agentHealth] = await Promise.all([
      listBackups(actor),
      getBackupSchedule(actor),
      getBackupNotificationSettings(actor),
      getBackupAgentReadiness(),
    ]);
  } catch (error) {
    return (
      <AppShell actor={actor} title="Backup & Restore">
        <section className="workspace-page">
          <p className="notice error" role="alert">
            {error instanceof Error ? error.message : "Backup access is unavailable."}
          </p>
        </section>
      </AppShell>
    );
  }
  return (
    <AppShell actor={actor} title="Backup & Restore">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Disaster Recovery</span>
            <h1>Backup &amp; Restore</h1>
            <p>Encrypted database/media backups, verification, isolated drills and retention.</p>
          </div>
        </div>
        {query.notice ? (
          <p className="notice" role="status">
            {query.notice.replaceAll("-", " ")}
          </p>
        ) : null}
        {query.error ? (
          <p className="notice error" role="alert">
            {query.error}
          </p>
        ) : null}
        <section className="panel">
          <h2>Agent Readiness</h2>
          <p className={agentHealth.status === "ready" ? "notice" : "notice error"} role="status">
            {agentHealthMessage(agentHealth)}
          </p>
          <p className="muted">
            Reachable: {agentHealth.reachable ? "yes" : "no"} · Status: {agentHealth.status}
            {agentHealth.checks
              ? ` · Dependencies: ${agentHealth.checks.dependencies} · Storage: ${agentHealth.checks.storage} · Off-site: ${agentHealth.checks.offsite}`
              : ""}
          </p>
        </section>
        <section className="panel">
          <h2>Manual Backup</h2>
          <p className="muted">
            Backups are created by the isolated backup agent and encrypted before storage. The web
            application has no Docker socket or arbitrary shell access.
          </p>
          <form action={createBackupAction} className="inline-actions">
            <button className="primary-button" name="type" value="MANUAL">
              Create Backup Now
            </button>
            <button className="secondary-button" name="type" value="PRE_UPGRADE">
              Pre-Upgrade Backup
            </button>
          </form>
          <form action={signingKeyBackupAction}>
            <button className="secondary-button">Encrypted Signing-Key Backup</button>
          </form>
          <form action={importBackupAction} className="inline-actions">
            <input
              accept=".enc"
              aria-label="Encrypted backup archive"
              name="backupFile"
              required
              type="file"
            />
            <button className="secondary-button">Import Encrypted Backup</button>
          </form>
        </section>
        <section className="panel">
          <h2>Schedule &amp; Retention</h2>
          <form action={scheduleBackupAction} className="form-grid">
            <label className="check-field">
              <input defaultChecked={schedule?.enabled} name="enabled" type="checkbox" />
              Automatic backups enabled
            </label>
            <label className="field">
              Interval (hours)
              <input
                defaultValue={schedule?.intervalHours ?? 24}
                min={1}
                max={720}
                name="intervalHours"
                type="number"
              />
            </label>
            <label className="field">
              Retention (days)
              <input
                defaultValue={schedule?.retentionDays ?? 30}
                min={1}
                max={3650}
                name="retentionDays"
                type="number"
              />
            </label>
            <button className="primary-button form-submit">Save Schedule</button>
          </form>
          <p className="muted">
            Automated backups are opt-in. Retention deletion and scheduled runs are handled by the
            worker; no production restore is exposed here. The off-site destination is configured
            only on the protected host agent and cannot be supplied from this page.
          </p>
        </section>
        <section className="panel">
          <h2>Backup Notifications</h2>
          <p className="muted">
            Administrator email alerts cover backup completion, failures, verification, storage,
            missed schedules and isolated restore drills. Notification delivery never changes the
            recorded backup outcome.
          </p>
          <form action={notificationSettingsAction} className="form-grid">
            <label className="check-field field full">
              <input defaultChecked={notificationSettings.enabled} name="enabled" type="checkbox" />
              Backup email notifications enabled
            </label>
            <label className="check-field">
              <input
                defaultChecked={notificationSettings.notifyOnSuccess}
                name="notifyOnSuccess"
                type="checkbox"
              />
              Successful backup completion
            </label>
            <label className="check-field">
              <input
                defaultChecked={notificationSettings.notifyOnFailure}
                name="notifyOnFailure"
                type="checkbox"
              />
              Backup failure, off-site failure and missed schedule
            </label>
            <label className="check-field">
              <input
                defaultChecked={notificationSettings.notifyOnVerificationFailure}
                name="notifyOnVerificationFailure"
                type="checkbox"
              />
              Verification failure
            </label>
            <label className="check-field">
              <input
                defaultChecked={notificationSettings.notifyOnStorageWarning}
                name="notifyOnStorageWarning"
                type="checkbox"
              />
              Insufficient storage warning
            </label>
            <label className="check-field">
              <input
                defaultChecked={notificationSettings.notifyOnRestoreDrill}
                name="notifyOnRestoreDrill"
                type="checkbox"
              />
              Isolated restore drill outcomes
            </label>
            <label className="field">
              Repeated-alert cooldown (minutes)
              <input
                defaultValue={notificationSettings.cooldownMinutes}
                max={1440}
                min={5}
                name="cooldownMinutes"
                type="number"
              />
            </label>
            <div className="field full">
              <span>Authorized Administrator recipients</span>
              <div className="check-list">
                {notificationSettings.availableRecipients.map((administrator) => (
                  <label className="check-field" key={administrator.id}>
                    <input
                      defaultChecked={notificationSettings.recipientUserIds.includes(
                        administrator.id,
                      )}
                      name="recipientUserIds"
                      type="checkbox"
                      value={administrator.id}
                    />
                    <span>
                      {administrator.name} <span className="muted">{administrator.email}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <button className="primary-button form-submit">Save Notification Settings</button>
          </form>
          <p className="muted">
            Only active Administrator accounts can be selected. Changes are audited and revalidated
            again when the worker sends a queued alert.
          </p>
        </section>
        <section className="panel">
          <h2>Backup History</h2>
          {backups.length ? (
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Created</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Size</th>
                    <th>Requested By</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((job) => (
                    <tr key={job.id}>
                      <td>{job.createdAt.toISOString()}</td>
                      <td>{job.type}</td>
                      <td>{job.status}</td>
                      <td>{job.sizeBytes ? `${Number(job.sizeBytes)} bytes` : "—"}</td>
                      <td>{job.requestedBy.name}</td>
                      <td>
                        <div className="inline-actions">
                          {job.artifactName ? (
                            <>
                              <form
                                action={requestBackupDownloadAction}
                                className="backup-download-form"
                              >
                                <input name="jobId" type="hidden" value={job.id} />
                                <input
                                  aria-label="Current password for backup download"
                                  name="password"
                                  placeholder="Current password"
                                  required
                                  type="password"
                                />
                                <button className="text-button">Download</button>
                              </form>
                              <form action={verifyBackupAction}>
                                <input name="jobId" type="hidden" value={job.id} />
                                <button className="text-button">Verify</button>
                              </form>
                              <form action={drillBackupAction}>
                                <input name="jobId" type="hidden" value={job.id} />
                                <button className="text-button">Isolated Drill</button>
                              </form>
                              {agentHealth.checks?.offsite === "ready" ? (
                                <form action={drillBackupAction}>
                                  <input name="jobId" type="hidden" value={job.id} />
                                  <input name="source" type="hidden" value="offsite" />
                                  <button className="text-button">Off-site Drill</button>
                                </form>
                              ) : null}
                            </>
                          ) : null}
                          {job.status !== "DELETED" ? (
                            <form action={deleteBackupAction}>
                              <input name="jobId" type="hidden" value={job.id} />
                              <button className="text-button">Delete</button>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">No backups yet.</div>
          )}
        </section>
      </section>
    </AppShell>
  );
}
