import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { FacultyDelegationFields } from "@/components/faculty/faculty-delegation-fields";
import { AppShell } from "@/components/layout/app-shell";
import {
  listAssignableClasses,
  listFacultyRoles,
} from "@/modules/access/services/faculty-permission-service";
import { listDepartments } from "@/modules/departments/services/department-service";
import { listCourseOptions } from "@/modules/catalog/services/course-service";
import { getFacultyDelegation } from "@/modules/faculty/services/faculty-delegation-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { replaceDelegationAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function FacultyDelegationPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const { userId } = await params;
  const query = await searchParams;
  let data: Awaited<ReturnType<typeof getFacultyDelegation>>;
  try {
    data = await getFacultyDelegation(actor, userId);
  } catch {
    notFound();
  }
  const [roles, classes, departments, courses] = await Promise.all([
    listFacultyRoles(actor),
    listAssignableClasses(actor),
    listDepartments(actor, true),
    listCourseOptions(actor),
  ]);
  const roleIds = [
    ...new Set(data.effective.flatMap((entry) => (entry.roleId ? [entry.roleId] : []))),
  ];
  const permissionKeys = data.effective
    .filter((entry) => entry.role === "Individual grant")
    .flatMap((entry) => entry.permissions);
  const scopes = [...new Set(data.effective.map((entry) => entry.scope))];
  const departmentId = data.effective.find((entry) => entry.department)?.department?.id ?? "";
  const courseId = data.effective.find((entry) => entry.course)?.course?.id ?? "";
  const classId = data.effective.find((entry) => entry.class)?.class?.id ?? "";

  return (
    <AppShell actor={actor} title="Faculty Delegation">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Delegated Administration</span>
            <h1>{data.user.name}</h1>
            <p>
              {data.user.email} · {data.user.facultyProfile?.department?.name ?? "No department"}
            </p>
          </div>
        </div>
        {query.notice === "updated" ? (
          <p className="notice" role="status">
            Delegation updated successfully.
          </p>
        ) : null}
        {query.error ? (
          <p className="notice error" role="alert">
            {query.error}
          </p>
        ) : null}
        {scopes.length > 1 ? (
          <p className="notice">
            This faculty member currently has multiple scopes. Saving this form will consolidate the
            selected roles and permissions under one scope.
          </p>
        ) : null}
        <section className="panel">
          <h2>Current effective permissions</h2>
          {data.effective.length ? (
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Scope</th>
                    <th scope="col">Department / Course / Class</th>
                    <th scope="col">Permissions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.effective.map((entry) => (
                    <tr key={entry.assignmentId}>
                      <td>{entry.role}</td>
                      <td>{entry.scope}</td>
                      <td>
                        {entry.department?.name ?? entry.class?.courseCode ?? "—"}
                        {entry.class ? ` · ${entry.class.section}` : ""}
                      </td>
                      <td>
                        <code>{entry.permissions.join(", ")}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">No delegated roles or permissions.</div>
          )}
        </section>
        <section className="panel">
          <form action={replaceDelegationAction} className="form-grid">
            <input name="userId" type="hidden" value={userId} />
            <FacultyDelegationFields
              classes={classes}
              classId={classId}
              courseId={courseId}
              departmentId={departmentId}
              courses={courses}
              departments={departments}
              roles={roles}
              scope={scopes[0] ?? "OWN"}
              selectedPermissions={permissionKeys}
              selectedRoleIds={roleIds}
              showDepartment
            />
            <div className="form-actions">
              <button className="primary-button">Save Delegation</button>
            </div>
          </form>
        </section>
        <Link className="secondary-button" href="/faculty">
          Back to Faculty Management
        </Link>
      </section>
    </AppShell>
  );
}
