import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import {
  listAssignableFaculty,
  listFacultyRoles,
  listRoleAssignments,
  permissionCatalogue,
} from "@/modules/access/services/faculty-permission-service";
import { listDepartments } from "@/modules/departments/services/department-service";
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

function PermissionFields({ selected = [] }: { selected?: string[] }) {
  const chosen = new Set(selected);
  return (
    <div className="permission-groups">
      {permissionCatalogue.map((group) => (
        <fieldset className="permission-group" key={group.group}>
          <legend>{group.group}</legend>
          <div className="permission-grid">
            {group.permissions.map((permission) => (
              <label className="check-field" key={permission.key}>
                <input
                  defaultChecked={chosen.has(permission.key)}
                  name="permissions"
                  type="checkbox"
                  value={permission.key}
                />
                {permission.label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export default async function RolesPermissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const params = await searchParams;
  const [roles, assignments, faculty, departments] = await Promise.all([
    listFacultyRoles(actor),
    listRoleAssignments(actor),
    listAssignableFaculty(actor),
    listDepartments(actor, true),
  ]);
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
              Grant faculty specific administrative responsibilities without granting the protected
              Administrator role. All checks are enforced server-side.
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
            <PermissionFields />
            <button className="primary-button form-submit">Create Role</button>
          </form>
        </details>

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
                {roles.map((role) => (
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
                              <PermissionFields
                                selected={role.permissions.map(
                                  (permission) => permission.permission,
                                )}
                              />
                              <button className="secondary-button form-submit">
                                Save Permissions
                              </button>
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
        </section>

        <details className="panel">
          <summary className="panel-summary">Assign Delegated Role</summary>
          <form action={assignRoleAction} className="form-grid">
            <label className="field">
              Faculty
              <select name="userId" required>
                <option value="">Select an active faculty account</option>
                {faculty.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} · {user.email}
                    {user.facultyProfile?.department
                      ? ` · ${user.facultyProfile.department.name}`
                      : ""}
                  </option>
                ))}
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
            <button className="primary-button form-submit">Assign Role</button>
          </form>
        </details>

        <section className="panel">
          <h2>Faculty Role Assignments</h2>
          {assignments.length ? (
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Faculty</th>
                    <th scope="col">Role</th>
                    <th scope="col">Scope</th>
                    <th scope="col">Department</th>
                    <th scope="col">Effective Permissions</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => (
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
