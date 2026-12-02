import { notFound, redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { hasPermission } from "@/modules/access/services/faculty-permission-service";
import { listFacultyAccessTargets } from "@/modules/faculty/services/faculty-delegation-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { resetFacultyPasswordDelegatedAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function FacultySupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  if (actor.role !== "ADMIN" && !(await hasPermission(actor, "faculty.password.reset"))) {
    notFound();
  }
  const query = await searchParams;
  const targets = await listFacultyAccessTargets(actor);

  return (
    <AppShell actor={actor} title="Faculty Support">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Delegated Account Support</span>
            <h1>Faculty Support</h1>
            <p>
              Reset eligible faculty passwords within your authorized scope. Administrator accounts
              and out-of-scope faculty are never available.
            </p>
          </div>
        </div>
        {query.notice === "reset" ? (
          <p className="notice" role="status">
            Faculty password reset successfully. Existing sessions were revoked and the action was
            audited.
          </p>
        ) : null}
        {query.error ? (
          <p className="notice error" role="alert">
            {query.error}
          </p>
        ) : null}
        <section className="panel">
          <h2>Eligible faculty accounts</h2>
          {targets.length ? (
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Faculty</th>
                    <th scope="col">Department</th>
                    <th scope="col">Temporary Password</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {targets.map((target) => (
                    <tr key={target.id}>
                      <td>
                        {target.name}
                        <br />
                        <span className="muted">{target.email}</span>
                      </td>
                      <td>{target.facultyProfile?.department?.name ?? "—"}</td>
                      <td colSpan={2}>
                        <form
                          action={resetFacultyPasswordDelegatedAction}
                          className="inline-actions"
                        >
                          <input name="userId" type="hidden" value={target.id} />
                          <label className="field">
                            <span className="sr-only">Temporary password for {target.name}</span>
                            <input
                              autoComplete="new-password"
                              maxLength={200}
                              minLength={14}
                              name="temporaryPassword"
                              placeholder="Minimum 14 characters"
                              required
                              type="password"
                            />
                          </label>
                          <button className="danger-button">Reset Password</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              No faculty accounts are within your delegated support scope.
            </div>
          )}
        </section>
      </section>
    </AppShell>
  );
}
