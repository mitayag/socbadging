import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { DataTable } from "@/components/ui/data-table";
import {
  departmentPageSizes,
  listDepartmentHeads,
  listDepartmentsPaginated,
  type DepartmentListStatus,
  type DepartmentPageSize,
  type DepartmentSort,
} from "@/modules/departments/services/department-management-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  createDepartmentAction,
  deleteDepartmentAction,
  statusDepartmentAction,
  updateDepartmentAction,
} from "./actions";

export const dynamic = "force-dynamic";

const noticeMessages: Record<string, string> = {
  created: "Department created successfully.",
  updated: "Department updated successfully.",
  archived: "Department archived. Existing assignments were preserved.",
  reopened: "Department restored.",
  deleted: "Department deleted.",
};

function parseSort(value: string | undefined): DepartmentSort {
  return value === "code" || value === "status" || value === "updated" ? value : "name";
}

function parsePageSize(value: string | undefined): DepartmentPageSize {
  const parsed = Number(value);
  return departmentPageSizes.includes(parsed as DepartmentPageSize)
    ? (parsed as DepartmentPageSize)
    : 10;
}

function parseStatus(value: string | undefined): DepartmentListStatus | undefined {
  return value === "ACTIVE" || value === "ARCHIVED" ? value : undefined;
}

function DepartmentFields({
  item,
  heads,
}: {
  item?: {
    name: string;
    code: string | null;
    description: string | null;
    headUserId: string | null;
  };
  heads: Array<{ id: string; name: string; email: string; role: string }>;
}) {
  return (
    <>
      <label className="field">
        Department Name
        <input defaultValue={item?.name} maxLength={191} minLength={2} name="name" required />
      </label>
      <label className="field">
        Department Code
        <input defaultValue={item?.code ?? ""} maxLength={50} name="code" placeholder="e.g. SOC" />
      </label>
      <label className="field">
        Department Head
        <select defaultValue={item?.headUserId ?? ""} name="headUserId">
          <option value="">Not assigned</option>
          {heads.map((head) => (
            <option key={head.id} value={head.id}>
              {head.name} · {head.email}
            </option>
          ))}
        </select>
      </label>
      <label className="field full">
        Description
        <textarea defaultValue={item?.description ?? ""} maxLength={4000} name="description" />
      </label>
    </>
  );
}

export default async function DepartmentsPage({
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
  const [result, heads] = await Promise.all([
    listDepartmentsPaginated(actor, {
      query: params.q ?? "",
      status,
      sort,
      page,
      pageSize,
    }),
    listDepartmentHeads(actor),
  ]);
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    if (status) next.set("status", status);
    next.set("sort", sort);
    next.set("pageSize", String(result.pageSize));
    next.set("page", String(nextPage));
    return `/departments?${next.toString()}`;
  };

  return (
    <AppShell actor={actor} title="Departments">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Institutional Structure</span>
            <h1>Departments</h1>
            <p>
              Manage the centralized department directory used by faculty accounts, delegated scopes
              and monitoring reports.
            </p>
          </div>
        </div>
        {params.notice && noticeMessages[params.notice] ? (
          <p className="notice" role="status">
            {noticeMessages[params.notice]}
          </p>
        ) : null}
        {params.error ? (
          <p className="notice error" role="alert">
            {params.error}
          </p>
        ) : null}

        <details className="panel">
          <summary className="panel-summary">Create Department</summary>
          <form action={createDepartmentAction} className="form-grid">
            <DepartmentFields heads={heads} />
            <button className="primary-button form-submit">Create Department</button>
          </form>
        </details>

        <form className="filters">
          <input name="q" defaultValue={params.q} placeholder="Search name, code or description" />
          <select
            aria-label="Filter departments by status"
            name="status"
            defaultValue={status ?? ""}
          >
            <option value="">All Statuses</option>
            <option>ACTIVE</option>
            <option>ARCHIVED</option>
          </select>
          <select aria-label="Sort departments" name="sort" defaultValue={sort}>
            <option value="name">Sort: Name</option>
            <option value="code">Sort: Code</option>
            <option value="status">Sort: Status</option>
            <option value="updated">Sort: Recently Updated</option>
          </select>
          <select aria-label="Departments per page" name="pageSize" defaultValue={String(pageSize)}>
            {departmentPageSizes.map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
          <button className="secondary-button">Filter</button>
        </form>

        <DataTable
          caption="Centralized department directory"
          columns={[
            {
              key: "code",
              header: "Code",
              render: (row) => row.code || <span className="muted">—</span>,
            },
            {
              key: "name",
              header: "Department Name",
              render: (row) => (
                <div>
                  <strong>{row.name}</strong>
                  {row.description ? <p className="muted">{row.description}</p> : null}
                </div>
              ),
            },
            {
              key: "head",
              header: "Department Head",
              render: (row) => row.head?.name || <span className="muted">Not assigned</span>,
            },
            {
              key: "faculty",
              header: "Assigned Faculty",
              render: (row) => row._count.facultyProfiles,
            },
            {
              key: "status",
              header: "Status",
              render: (row) => (
                <span className={`status ${row.status.toLowerCase()}`}>{row.status}</span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              render: (row) => (
                <div className="faculty-actions">
                  <details>
                    <summary className="text-button">Edit</summary>
                    <form action={updateDepartmentAction} className="form-grid">
                      <input name="departmentId" type="hidden" value={row.id} />
                      <DepartmentFields heads={heads} item={row} />
                      <button className="secondary-button form-submit">Save Department</button>
                    </form>
                  </details>
                  {row.status === "ACTIVE" ? (
                    <ConfirmDialogButton
                      action={statusDepartmentAction}
                      confirmLabel="Archive Department"
                      description="Archiving preserves historical records and faculty assignments. Archived departments cannot be newly assigned."
                      fields={{ departmentId: row.id, status: "ARCHIVED" }}
                      title={`Archive ${row.name}?`}
                      triggerLabel="Archive"
                    />
                  ) : (
                    <form action={statusDepartmentAction}>
                      <input name="departmentId" type="hidden" value={row.id} />
                      <input name="status" type="hidden" value="ACTIVE" />
                      <button className="secondary-button">Restore</button>
                    </form>
                  )}
                  {row._count.facultyProfiles === 0 ? (
                    <ConfirmDialogButton
                      action={deleteDepartmentAction}
                      confirmLabel="Delete Department"
                      description="This department has no assigned faculty. Deletion is permanent and is recorded in the audit log."
                      fields={{ departmentId: row.id }}
                      title={`Delete ${row.name}?`}
                      triggerLabel="Delete"
                    />
                  ) : (
                    <span className="muted">Referenced by faculty</span>
                  )}
                </div>
              ),
            },
          ]}
          emptyMessage="No departments match these filters."
          label="Departments"
          nextHref={result.hasNext ? pageHref(result.page + 1) : undefined}
          pagination={{ ...result, totalPages: result.pageCount }}
          previousHref={result.hasPrevious ? pageHref(result.page - 1) : undefined}
          recordLabel="department"
          rowKey={(row) => row.id}
          rows={result.items}
        />
      </section>
    </AppShell>
  );
}
