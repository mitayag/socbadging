import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { listFacultySuspensionHistory } from "@/modules/faculty/services/faculty-lifecycle-service";
import { prisma } from "@/platform/db/prisma";

import { reactivateFacultyAction, resendActivationAction, suspendFacultyAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function FacultySuspensionPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  const { userId } = await params;
  const query = await searchParams;
  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      facultyProfile: { include: { department: true } },
      facultyRoleAssignments: { include: { role: { select: { name: true } } } },
    },
  });
  if (!target || target.role !== "FACULTY") notFound();
  let history: Awaited<ReturnType<typeof listFacultySuspensionHistory>>;
  try {
    history = await listFacultySuspensionHistory(actor, userId);
  } catch (error) {
    return (
      <AppShell actor={actor} title="Faculty Access">
        <section className="workspace-page">
          <p className="notice error" role="alert">
            {error instanceof Error ? error.message : "Access history is unavailable."}
          </p>
          <Link className="secondary-button" href="/faculty">
            Back to Faculty Management
          </Link>
        </section>
      </AppShell>
    );
  }
  return (
    <AppShell actor={actor} title="Faculty Access">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Account Security</span>
            <h1>{target.name}</h1>
            <p>
              {target.email} · {target.facultyProfile?.department?.name ?? "No department"}
            </p>
          </div>
          <span className={`status ${target.status.toLowerCase()}`}>{target.status}</span>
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
          <h2>Assigned Roles</h2>
          <p>
            {target.facultyRoleAssignments.map((item) => item.role.name).join(", ") ||
              "Standard Faculty"}
          </p>
        </section>
        <div className="form-grid">
          <section className="panel">
            <h2>Suspend Account</h2>
            <p className="muted">
              Suspension preserves account, classes and historical credentials.
            </p>
            <form action={suspendFacultyAction} className="form-grid">
              <input name="userId" type="hidden" value={userId} />
              <label className="field full">
                Administrative Reason
                <textarea minLength={5} name="reason" required rows={3} />
              </label>
              <label className="field full">
                Internal Remarks (optional)
                <textarea name="remarks" rows={2} />
              </label>
              <label className="field">
                Suspension Expiration (optional)
                <input name="expiresAt" type="datetime-local" />
              </label>
              <button className="danger-button form-submit">Suspend Account</button>
            </form>
          </section>
          <section className="panel">
            <h2>Reactivate Account</h2>
            <p className="muted">
              A new authenticated session will be required after reactivation.
            </p>
            <form action={reactivateFacultyAction} className="form-grid">
              <input name="userId" type="hidden" value={userId} />
              <label className="field full">
                Reactivation Reason
                <textarea minLength={5} name="reason" required rows={3} />
              </label>
              <label className="field full">
                Internal Remarks (optional)
                <textarea name="remarks" rows={2} />
              </label>
              <button className="primary-button form-submit">Reactivate Account</button>
            </form>
            <form action={resendActivationAction}>
              <input name="userId" type="hidden" value={userId} />
              <button className="secondary-button">Resend Activation Instructions</button>
            </form>
          </section>
        </div>
        <section className="panel">
          <h2>Suspension History</h2>
          {history.length ? (
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Previous</th>
                    <th>New</th>
                    <th>Reason</th>
                    <th>Effective</th>
                    <th>Expires</th>
                    <th>Authorized By</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td>{item.action}</td>
                      <td>{item.previousStatus}</td>
                      <td>{item.newStatus}</td>
                      <td>{item.reason}</td>
                      <td>{item.effectiveAt.toISOString()}</td>
                      <td>{item.expiresAt?.toISOString() ?? "Indefinite"}</td>
                      <td>{item.actor.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">No suspension history.</div>
          )}
        </section>
        <Link className="secondary-button" href="/faculty">
          Back to Faculty Management
        </Link>
      </section>
    </AppShell>
  );
}
