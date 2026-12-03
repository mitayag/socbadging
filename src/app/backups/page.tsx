import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getBackupSchedule, listBackups } from "@/modules/backup/services/backup-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

import {
  createBackupAction,
  deleteBackupAction,
  drillBackupAction,
  importBackupAction,
  requestBackupDownloadAction,
  scheduleBackupAction,
  signingKeyBackupAction,
  verifyBackupAction,
} from "./actions";

export const dynamic = "force-dynamic";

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
  try {
    [backups, schedule] = await Promise.all([listBackups(actor), getBackupSchedule(actor)]);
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
            <label className="field full">
              Off-site encrypted path (agent-side)
              <input defaultValue={schedule?.offsitePath ?? ""} name="offsitePath" />
            </label>
            <button className="primary-button form-submit">Save Schedule</button>
          </form>
          <p className="muted">
            Automated backups are opt-in. Retention deletion and scheduled runs are handled by the
            worker; no production restore is exposed here.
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
