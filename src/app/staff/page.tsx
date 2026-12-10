import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { DepartmentSelect } from "@/components/faculty/department-select";
import { DataTable } from "@/components/ui/data-table";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { listFacultyRoles } from "@/modules/access/services/faculty-permission-service";
import { listCourseOptions } from "@/modules/catalog/services/course-service";
import { listDepartments } from "@/modules/departments/services/department-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  listStaff,
  staffPageSizes,
  type StaffListSort,
  type StaffListStatus,
  type StaffPageSize,
} from "@/modules/staff/services/staff-service";
import {
  createStaffAction,
  editStaffAction,
  resetStaffAction,
  rolesStaffAction,
  statusStaffAction,
} from "./actions";

export const dynamic = "force-dynamic";

const statusLabels: Record<StaffListStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  SUSPENDED: "Suspended",
};

const noticeMessages: Record<string, string> = {
  created: "Staff account created. An activation email was queued for the institutional address.",
  updated: "Staff account updated.",
  reactivated: "Staff account reactivated.",
  deactivated: "Staff account deactivated.",
  suspended: "Staff account suspended. Existing sessions and tokens were revoked.",
  "access-reset":
    "Staff access was reset. A secure temporary password was generated and the reset email was queued. Existing sessions were revoked.",
  "roles-updated": "Staff role assignments updated.",
};

const returnKeys = ["q", "status", "roleId", "sort", "page", "pageSize"] as const;

function parseStatus(value: string | undefined): StaffListStatus | undefined {
  return value === "ACTIVE" || value === "INACTIVE" || value === "SUSPENDED" ? value : undefined;
}

function parseSort(value: string | undefined): StaffListSort {
  return value === "status" || value === "designation" ? value : "name";
}

function parsePageSize(value: string | undefined): StaffPageSize {
  const parsed = Number(value);
  return staffPageSizes.includes(parsed as StaffPageSize) ? (parsed as StaffPageSize) : 10;
}

function splitName(name: string) {
  const parts = name.trim().split(/\s+/);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

function HiddenQuery({ params }: { params: Record<string, string | undefined> }) {
  return (
    <>
      {returnKeys.map((key) =>
        params[key] ? <input key={key} name={key} type="hidden" value={params[key]} /> : null,
      )}
    </>
  );
}

type RoleOption = {
  id: string;
  name: string;
  isProtected: boolean;
  permissions: Array<{ permission: string }>;
};

function RoleCheckboxes({ roles, selected = [] }: { roles: RoleOption[]; selected?: string[] }) {
  const assignable = roles.filter((role) => !role.isProtected);
  const selectedSet = new Set(selected);
  if (!assignable.length) {
    return <p className="empty-state">No assignable roles are available.</p>;
  }
  return (
    <div className="role-template-grid">
      {assignable.map((role) => (
        <label className="check-field role-template-card" key={role.id}>
          <input
            defaultChecked={selectedSet.has(role.id)}
            name="roleIds"
            type="checkbox"
            value={role.id}
          />
          <span className="role-template-name">
            <span>{role.name}</span>
            <small className="role-permission-count">
              {role.permissions.length} permission{role.permissions.length === 1 ? "" : "s"}
            </small>
          </span>
        </label>
      ))}
    </div>
  );
}

function ScopeFields({
  departments,
  courses,
  departmentId = "",
  courseId = "",
  scope = "SCHOOL",
}: {
  departments: Array<{ id: string; name: string; code: string | null }>;
  courses: Array<{ id: string; code: string; title: string; status: string }>;
  departmentId?: string;
  courseId?: string;
  scope?: string;
}) {
  return (
    <>
      <label className="field">
        Assignment Scope
        <select defaultValue={scope} name="scope">
          <option value="SCHOOL">School-wide</option>
          <option value="DEPARTMENT">Department</option>
          <option value="COURSE">Explicit course</option>
          <option value="OWN">Own resources</option>
        </select>
      </label>
      <label className="field">
        Scope Department (department scope)
        <select defaultValue={departmentId} name="scopeDepartmentId">
          <option value="">Not applicable</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.code ? `${department.code} · ` : ""}
              {department.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Scope Course (course scope)
        <select defaultValue={courseId} name="scopeCourseId">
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
    </>
  );
}

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const params = await searchParams;
  const status = parseStatus(params.status);
  const sort = parseSort(params.sort);
  const pageSize = parsePageSize(params.pageSize);
  const page = Math.max(1, Number(params.page) || 1);
  const [result, departments, roles, courses] = await Promise.all([
    listStaff(actor, {
      query: params.q ?? "",
      status,
      roleId: params.roleId,
      sort,
      page,
      pageSize,
    }),
    listDepartments(actor, true),
    listFacultyRoles(actor),
    listCourseOptions(actor),
  ]);
  const activeDepartments = departments.filter((department) => department.status === "ACTIVE");
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    if (status) next.set("status", status);
    if (params.roleId) next.set("roleId", params.roleId);
    next.set("sort", sort);
    next.set("pageSize", String(result.pageSize));
    next.set("page", String(nextPage));
    return `/staff?${next.toString()}`;
  };
  const notice = params.notice ? noticeMessages[params.notice] : null;
  const hasFilters = Boolean(params.q || status || params.roleId || params.sort || params.pageSize);

  return (
    <AppShell actor={actor} title="Staff Management">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Administration</span>
            <h1>Staff Management</h1>
            <p>
              Create Staff / Non-Faculty accounts and delegate custom roles. Staff never receive
              Faculty teaching, class-ownership or protected Administrator privileges.
            </p>
          </div>
        </div>
        {params.error ? (
          <p className="form-error" role="alert">
            {params.error}
          </p>
        ) : null}
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}

        <details className="panel" open={params.create === "1" ? true : undefined}>
          <summary className="panel-summary">Add Staff Account</summary>
          <form action={createStaffAction} className="form-grid">
            <HiddenQuery params={params} />
            <label className="field">
              First Name
              <input maxLength={95} name="firstName" required />
            </label>
            <label className="field">
              Last Name
              <input maxLength={95} name="lastName" required />
            </label>
            <label className="field">
              Institutional Email
              <input name="email" required type="email" />
            </label>
            <label className="field">
              Designation
              <input maxLength={191} name="designation" placeholder="e.g. Department Secretary" />
            </label>
            <label className="field">
              Department
              <DepartmentSelect departments={departments} />
            </label>
            <div className="form-section full">
              <div className="form-section-heading">
                <h3>Assigned custom roles</h3>
                <p className="muted">
                  Select one or more roles. Role permissions are enforced server-side; Course
                  Catalog roles require School-wide scope.
                </p>
              </div>
              <RoleCheckboxes roles={roles} />
            </div>
            <ScopeFields courses={courses} departments={activeDepartments} />
            <div className="form-note full">
              <strong>Account activation</strong>
              <p>
                An activation email will be queued for the institutional address. The staff member
                establishes their own permanent password through the single-use activation link.
              </p>
            </div>
            <div className="form-actions full">
              <button className="primary-button">Create Staff Account</button>
            </div>
          </form>
        </details>

        <form className="filters faculty-toolbar" role="search">
          <input
            aria-label="Search staff"
            defaultValue={params.q}
            name="q"
            placeholder="Search name, email, designation or department"
          />
          <select aria-label="Account status" defaultValue={status ?? ""} name="status">
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <select aria-label="Filter by role" defaultValue={params.roleId ?? ""} name="roleId">
            <option value="">All Roles</option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </select>
          <select aria-label="Sort by" defaultValue={sort} name="sort">
            <option value="name">Name</option>
            <option value="designation">Designation</option>
            <option value="status">Status</option>
          </select>
          <select aria-label="Rows per page" defaultValue={String(pageSize)} name="pageSize">
            {staffPageSizes.map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
          <button className="secondary-button">Apply</button>
          {hasFilters ? (
            <a className="text-button" href="/staff">
              Reset
            </a>
          ) : null}
        </form>

        <DataTable
          caption="Staff accounts"
          columns={[
            {
              key: "name",
              header: "Name",
              render: (item) => <span className="faculty-name">{item.name}</span>,
            },
            {
              key: "email",
              header: "Institutional Email",
              render: (item) => <span className="faculty-email">{item.email}</span>,
            },
            {
              key: "designation",
              header: "Designation",
              render: (item) => item.staffProfile?.designation || <span className="muted">—</span>,
            },
            {
              key: "department",
              header: "Department",
              render: (item) =>
                item.staffProfile?.department?.name || <span className="muted">—</span>,
            },
            {
              key: "roles",
              header: "Assigned Custom Roles",
              render: (item) =>
                item.facultyRoleAssignments.length ? (
                  <div className="stacked-meta">
                    {item.facultyRoleAssignments.map((assignment) => (
                      <span key={assignment.id}>
                        {assignment.role.name} · {assignment.scope}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="muted">No operational roles</span>
                ),
            },
            {
              key: "status",
              header: "Account Status",
              render: (item) => (
                <span className={`status ${item.status.toLowerCase()}`}>
                  {statusLabels[item.status as StaffListStatus]}
                </span>
              ),
            },
            {
              key: "lastLogin",
              header: "Last Login",
              render: (item) =>
                item.lastLoginAt ? item.lastLoginAt.toISOString().slice(0, 10) : "—",
            },
            {
              key: "actions",
              header: "Actions",
              render: (item) => {
                const { firstName, lastName } = splitName(item.name);
                const selectedRoleIds = item.facultyRoleAssignments.map(
                  (assignment) => assignment.role.id,
                );
                const currentScope = item.facultyRoleAssignments[0]?.scope ?? "SCHOOL";
                return (
                  <div className="inline-actions">
                    <details>
                      <summary className="text-button">Edit</summary>
                      <form action={editStaffAction} className="form-grid">
                        <HiddenQuery params={params} />
                        <input name="userId" type="hidden" value={item.id} />
                        <label className="field">
                          First Name
                          <input
                            defaultValue={firstName}
                            maxLength={95}
                            name="firstName"
                            required
                          />
                        </label>
                        <label className="field">
                          Last Name
                          <input defaultValue={lastName} maxLength={95} name="lastName" required />
                        </label>
                        <label className="field">
                          Institutional Email
                          <input defaultValue={item.email} name="email" required type="email" />
                        </label>
                        <label className="field">
                          Designation
                          <input
                            defaultValue={item.staffProfile?.designation ?? ""}
                            maxLength={191}
                            name="designation"
                          />
                        </label>
                        <label className="field full">
                          Department
                          <DepartmentSelect
                            currentDepartmentId={item.staffProfile?.departmentId ?? undefined}
                            departments={departments}
                          />
                        </label>
                        <div className="form-actions">
                          <button className="secondary-button">Save Changes</button>
                        </div>
                      </form>
                    </details>
                    <details>
                      <summary className="text-button">Roles</summary>
                      <form action={rolesStaffAction} className="form-grid">
                        <HiddenQuery params={params} />
                        <input name="userId" type="hidden" value={item.id} />
                        <div className="form-section full">
                          <p className="muted">
                            Currently assigned:{" "}
                            {item.facultyRoleAssignments.length
                              ? item.facultyRoleAssignments
                                  .map((assignment) => assignment.role.name)
                                  .join(", ")
                              : "none"}
                          </p>
                          <RoleCheckboxes roles={roles} selected={selectedRoleIds} />
                        </div>
                        <ScopeFields
                          courses={courses}
                          departments={activeDepartments}
                          scope={currentScope}
                        />
                        <div className="form-actions">
                          <button className="secondary-button">Save Roles</button>
                        </div>
                      </form>
                    </details>
                    <ConfirmDialogButton
                      action={resetStaffAction}
                      confirmLabel="Reset Access"
                      description="Generates a secure temporary password, revokes existing sessions and queues a reset email. The password is never shown in the audit log."
                      fields={{ userId: item.id }}
                      title={`Reset access for ${item.name}?`}
                      triggerLabel="Reset Access"
                    />
                    {item.status === "ACTIVE" ? (
                      <ConfirmDialogButton
                        action={statusStaffAction}
                        confirmLabel="Suspend Account"
                        description="Suspension prevents sign-in, revokes active sessions and invalidates pending activation and reset tokens. Role assignments are preserved."
                        fields={{ userId: item.id, status: "SUSPENDED" }}
                        title={`Suspend ${item.name}?`}
                        triggerLabel="Suspend"
                      />
                    ) : (
                      <form action={statusStaffAction}>
                        <HiddenQuery params={params} />
                        <input name="userId" type="hidden" value={item.id} />
                        <input name="status" type="hidden" value="ACTIVE" />
                        <button className="secondary-button">Reactivate</button>
                      </form>
                    )}
                  </div>
                );
              },
            },
          ]}
          emptyMessage="No staff accounts match these filters."
          label="Staff accounts"
          nextHref={result.hasNext ? pageHref(result.page + 1) : undefined}
          pagination={{
            page: result.page,
            pageSize: result.pageSize,
            total: result.total,
            totalPages: result.pageCount,
            hasNext: result.hasNext,
            hasPrevious: result.hasPrevious,
          }}
          previousHref={result.hasPrevious ? pageHref(result.page - 1) : undefined}
          recordLabel="staff account"
          rows={result.items}
          rowKey={(item) => item.id}
        />
        <p className="muted faculty-footnote">
          Staff accounts are never represented as Faculty and never receive class ownership or badge
          issuance privileges automatically. Accounts with operational history are retained.
        </p>
      </section>
    </AppShell>
  );
}
