import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { PermissionPicker } from "@/components/access/permission-picker";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import {
  listAssignableFaculty,
  listFacultyRoles,
  listRoleAssignments,
  permissionCatalogue,
} from "@/modules/access/services/faculty-permission-service";
import { listDepartments } from "@/modules/departments/services/department-service";
import { listCourseOptions } from "@/modules/catalog/services/course-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  assignRoleAction,
  createRoleAction,
  deleteRoleAction,
  revokeRoleAction,
  updateRoleAction,
} from "./actions";

export const dynamic = "force-dynamic";

const notices: Record<string, string> = {
  "role-created": "Role created successfully.",
  "role-updated": "Role permissions updated.",
  "role-deleted": "Role deleted.",
  "role-assigned": "Role assigned successfully.",
  "role-revoked": "Role assignment revoked.",
};

export default async function RolesPermissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const params = await searchParams;
  const roleQuery = params.q?.trim().toLowerCase() ?? "";
  const [roles, assignments, faculty, departments, courses] = await Promise.all([
    listFacultyRoles(actor),
    listRoleAssignments(actor),
    listAssignableFaculty(actor),
    listDepartments(actor, true),
    listCourseOptions(actor),
  ]);
  const visibleRoles = roleQuery
    ? roles.filter(
        (role) =>
          role.name.toLowerCase().includes(roleQuery) ||
          role.slug.toLowerCase().includes(roleQuery) ||
          role.description?.toLowerCase().includes(roleQuery) ||
          role.permissions.some((permission) =>
            permission.permission.toLowerCase().includes(roleQuery),
          ),
      )
    : roles;
  const visibleAssignments = roleQuery
    ? assignments.filter(
        (assignment) =>
          assignment.user.name.toLowerCase().includes(roleQuery) ||
          assignment.user.email.toLowerCase().includes(roleQuery) ||
          assignment.role.name.toLowerCase().includes(roleQuery),
      )
    : assignments;
  const assignableRoles = roles.filter((role) => !role.isProtected);
  const activeDepartments = departments.filter((department) => department.status === "ACTIVE");

  return (
    <AppShell actor={actor} title="Roles & Permissions">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Delegated Administration</span>
            <h1>Roles &amp; Permissions</h1>
            <p>
              Grant eligible Faculty and Staff personnel specific administrative responsibilities
              without granting the protected Administrator role. All permissions are enforced
              server-side.
            </p>
          </div>
        </div>
        {params.notice && notices[params.notice] ? (
          <p className="notice" role="status">
            {notices[params.notice]}
          </p>
        ) : null}
        {params.error ? (
          <p className="notice error" role="alert">
            {params.error}
          </p>
        ) : null}

        <details className="panel">
          <summary className="panel-summary">Create Custom Role</summary>
          <form action={createRoleAction} className="form-grid">
            <label className="field">
              Role Name
              <input maxLength={191} minLength={2} name="name" required />
            </label>
            <label className="field">
              Slug (optional)
              <input maxLength={100} name="slug" pattern="[a-z0-9-]+" placeholder="custom-role" />
            </label>
            <label className="field full">
              Description
              <input maxLength={2000} name="description" />
            </label>
            <PermissionPicker catalogue={permissionCatalogue} />
            <div className="form-actions">
              <button className="primary-button">Create Role</button>
            </div>
          </form>
        </details>

        <form className="filters">
          <input
            defaultValue={params.q}
            name="q"
            placeholder="Search roles, permissions, or Faculty and Staff assignments"
          />
          <button className="secondary-button">Search</button>
        </form>

        <section className="panel">
          <h2>Role Directory</h2>
          <div className="data-table-scroll" role="region" tabIndex={0}>
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Role</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Permissions</th>
                  <th scope="col">Assignments</th>
                  <th scope="col">Protection</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRoles.map((role) => (
                  <tr key={role.id}>
                    <td>
                      <strong>{role.name}</strong>
                      {role.description ? <p className="muted">{role.description}</p> : null}
                    </td>
                    <td>
                      <code>{role.slug}</code>
                    </td>
                    <td>{role.permissions.length}</td>
                    <td>{role._count.assignments}</td>
                    <td>
                      {role.isProtected ? (
                        <span className="status active">Protected</span>
                      ) : role.isSystem ? (
                        <span className="status approved">System</span>
                      ) : (
                        <span className="muted">Custom</span>
                      )}
                    </td>
                    <td>
                      <div className="faculty-actions">
                        {role.isProtected ? (
                          <span className="muted">Locked</span>
                        ) : (
                          <details>
                            <summary className="text-button">Edit Permissions</summary>
                            <form action={updateRoleAction} className="form-grid">
                              <input name="roleId" type="hidden" value={role.id} />
                              <label className="field">
                                Role Name
                                <input
                                  defaultValue={role.name}
                                  disabled={role.isSystem}
                                  maxLength={191}
                                  name="name"
                                  required
                                />
                              </label>
                              <label className="field full">
                                Description
                                <input
                                  defaultValue={role.description ?? ""}
                                  maxLength={2000}
                                  name="description"
                                />
                              </label>
                              <PermissionPicker
                                catalogue={permissionCatalogue}
                                selected={role.permissions.map(
                                  (permission) => permission.permission,
                                )}
                              />
                              <div className="form-actions">
                                <button className="secondary-button">Save Permissions</button>
                              </div>
                            </form>
                          </details>
                        )}
                        {!role.isProtected && !role.isSystem && role._count.assignments === 0 ? (
                          <ConfirmDialogButton
                            action={deleteRoleAction}
                            confirmLabel="Delete Role"
                            description="This custom role has no assignments. Deletion is permanent and audited."
                            fields={{ roleId: role.id }}
                            title={`Delete ${role.name}?`}
                            triggerLabel="Delete"
                          />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visibleRoles.length ? (
            <div className="empty-state">No roles match this search.</div>
          ) : null}
        </section>

        <details className="panel">
          <summary className="panel-summary">Assign Delegated Role</summary>
          <form action={assignRoleAction} className="form-grid">
            <label className="field">
              Account
              <select name="userId" required>
                <option value="">Select an active Faculty or Staff account</option>
                {faculty.map((user) => {
                  const department =
                    user.facultyProfile?.department?.name ??
                    user.staffProfile?.department?.name ??
                    null;
                  return (
                    <option key={user.id} value={user.id}>
                      {user.name} · {user.email} · {user.role === "STAFF" ? "Staff" : "Faculty"}
                      {department ? ` · ${department}` : ""}
                    </option>
                  );
                })}
              </select>
            </label>
            <label className="field">
              Role
              <select name="roleId" required>
                <option value="">Select a delegated role</option>
                {assignableRoles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Scope
              <select defaultValue="DEPARTMENT" name="scope">
                <option value="OWN">Own resources</option>
                <option value="DEPARTMENT">Department</option>
                <option value="COURSE">Explicit course</option>
                <option value="CLASS">Explicit class</option>
                <option value="SCHOOL">School-wide</option>
              </select>
            </label>
            <label className="field">
              Department (for department scope)
              <select name="departmentId">
                <option value="">Not applicable</option>
                {activeDepartments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.code ? `${department.code} · ` : ""}
                    {department.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Course (for course scope)
              <select name="courseId">
                <option value="">Not applicable</option>
                {courses
                  .filter((course) => course.status === "ACTIVE")
                  .map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} · {course.title}
                    </option>
                  ))}
              </select>
            </label>
            <div className="form-actions">
              <button className="primary-button">Assign Role</button>
            </div>
          </form>
        </details>

        <section className="panel">
          <h2>Faculty and Staff Role Assignments</h2>
          {assignments.length ? (
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Role</th>
                    <th scope="col">Scope</th>
                    <th scope="col">Department</th>
                    <th scope="col">Course</th>
                    <th scope="col">Effective Permissions</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAssignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>
                        {assignment.user.name}
                        <br />
                        <span className="muted">{assignment.user.email}</span>
                      </td>
                      <td>{assignment.role.name}</td>
                      <td>{assignment.scope}</td>
                      <td>{assignment.department?.name ?? "—"}</td>
                      <td>
                        {assignment.course
                          ? `${assignment.course.code} · ${assignment.course.title}`
                          : "—"}
                      </td>
                      <td>
                        <details>
                          <summary className="text-button">View</summary>
                          <ul>
                            {roles
                              .find((role) => role.id === assignment.roleId)
                              ?.permissions.map((permission) => (
                                <li key={permission.permission}>
                                  <code>{permission.permission}</code>
                                </li>
                              ))}
                          </ul>
                        </details>
                      </td>
                      <td>
                        <ConfirmDialogButton
                          action={revokeRoleAction}
                          confirmLabel="Revoke Role"
                          description="Revoking this assignment removes the delegated permissions immediately. The change is audited."
                          fields={{ assignmentId: assignment.id }}
                          title={`Revoke ${assignment.role.name} from ${assignment.user.name}?`}
                          triggerLabel="Revoke"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">No delegated role assignments yet.</div>
          )}
        </section>
      </section>
    </AppShell>
  );
}
