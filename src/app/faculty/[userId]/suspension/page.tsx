import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  getFacultyAccountAccess,
  listFacultyAccountAuthorizations,
  listFacultySuspensionHistory,
} from "@/modules/faculty/services/faculty-lifecycle-service";
import { prisma } from "@/platform/db/prisma";

import {
  grantAccountAuthorizationAction,
  reactivateFacultyAction,
  resendActivationAction,
  revokeAccountAuthorizationAction,
  suspendFacultyAction,
} from "./actions";

const accountPermissionDescriptions = {
  "faculty.suspend": "Suspend only this explicitly authorized faculty account.",
  "faculty.reactivate": "Reactivate this account when delegation permits it.",
  "faculty.suspension.view": "View confidential suspension history and administrative reasons.",
} as const;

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
  const admin = actor.role === "ADMIN";
  const [delegates, authorizations] = admin
    ? await Promise.all([
        prisma.user.findMany({
          where: { role: "FACULTY", status: "ACTIVE", id: { not: userId } },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" },
          take: 500,
        }),
        listFacultyAccountAuthorizations(actor, userId),
      ])
    : [[], []];
  let access: Awaited<ReturnType<typeof getFacultyAccountAccess>>;
  let history: Awaited<ReturnType<typeof listFacultySuspensionHistory>> = [];
  try {
    access = await getFacultyAccountAccess(actor, userId);
    if (!access.canAccess) {
      throw new Error("This faculty account is outside your explicitly authorized account scope.");
    }
    if (access.canViewHistory) history = await listFacultySuspensionHistory(actor, userId);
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
          {access.canSuspend ? (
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
          ) : null}
          {access.canReactivate || access.canSuspend ? (
            <section className="panel">
              <h2>Reactivate Account</h2>
              <p className="muted">
                A new authenticated session will be required after reactivation.
              </p>
              {access.canReactivate ? (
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
              ) : null}
              {access.canSuspend ? (
                <form action={resendActivationAction}>
                  <input name="userId" type="hidden" value={userId} />
                  <button className="secondary-button">Resend Activation Instructions</button>
                </form>
              ) : null}
            </section>
          ) : null}
        </div>
        {admin ? (
          <section className="panel">
            <h2>Delegated Account Authority</h2>
            <p className="muted">
              Department scope alone does not grant account-wide suspension authority. Designate
              explicit faculty targets here. Suspend/reactivate permits only the named action on
              this account; viewing separately reveals confidential history and administrative
              reasons.
            </p>
            <form action={grantAccountAuthorizationAction} className="form-grid">
              <input name="targetUserId" type="hidden" value={userId} />
              <label className="field">
                Authorized Faculty
                <select name="actorUserId" required>
                  <option value="">Select faculty</option>
                  {delegates.map((delegate) => (
                    <option key={delegate.id} value={delegate.id}>
                      {delegate.name} · {delegate.email}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Permission
                <select name="permission">
                  <option value="faculty.suspend">Suspend this account</option>
                  <option value="faculty.reactivate">Reactivate this account</option>
                  <option value="faculty.suspension.view">
                    View confidential suspension history
                  </option>
                </select>
              </label>
              <button className="primary-button form-submit">Grant Account Authority</button>
            </form>
            {authorizations.length ? (
              <div className="data-table-scroll" role="region" tabIndex={0}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Delegated Official</th>
                      <th>Permission</th>
                      <th>Allows</th>
                      <th>Granted</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {authorizations.map((authorization) => (
                      <tr key={authorization.id}>
                        <td>
                          {authorization.actor.name} · {authorization.actor.email}
                        </td>
                        <td>{authorization.permission}</td>
                        <td>
                          {accountPermissionDescriptions[
                            authorization.permission as keyof typeof accountPermissionDescriptions
                          ] ?? "Explicit target-account permission."}
                        </td>
                        <td>{authorization.createdAt.toISOString().slice(0, 10)}</td>
                        <td>
                          <form action={revokeAccountAuthorizationAction}>
                            <input name="targetUserId" type="hidden" value={userId} />
                            <input name="authorizationId" type="hidden" value={authorization.id} />
                            <button className="text-button">Revoke</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No explicit account delegates.</div>
            )}
          </section>
        ) : null}
        {access.canViewHistory ? (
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
        ) : (
          <section className="panel">
            <h2>Confidential Suspension History</h2>
            <p className="muted">
              Suspension history and administrative reasons are hidden. They require an explicit
              faculty.suspension.view grant for this account.
            </p>
          </section>
        )}
        <Link className="secondary-button" href="/faculty">
          Back to Faculty Management
        </Link>
      </section>
    </AppShell>
  );
}
