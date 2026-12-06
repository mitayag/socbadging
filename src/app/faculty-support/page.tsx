import { notFound, redirect } from "next/navigation";

import { FacultySupportRowActions } from "@/components/faculty/faculty-support-row-actions";
import { AppShell } from "@/components/layout/app-shell";
import { DataTable } from "@/components/ui/data-table";
import {
  facultyPageSizes,
  type FacultyListSort,
  type FacultyListStatus,
  type FacultyPageSize,
} from "@/modules/faculty/services/faculty-service";
import {
  getFacultySupportAccess,
  listFacultySupportRecords,
} from "@/modules/faculty/services/faculty-support-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  reactivateFacultySupportAction,
  resendFacultyActivationSupportAction,
  resetFacultyPasswordDelegatedAction,
  suspendFacultySupportAction,
} from "./actions";

export const dynamic = "force-dynamic";

const statusLabels: Record<"ACTIVE" | "INACTIVE" | "SUSPENDED", string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  SUSPENDED: "Suspended",
};

const noticeMessages: Record<string, string> = {
  "password-reset":
    "Faculty password reset. A secure temporary password was generated and the password-reset email was queued for the registered institutional email. Existing sessions were revoked and the action was audited.",
  "activation-resent": "Faculty activation instructions queued for delivery.",
  suspended: "Faculty account suspended.",
  reactivated: "Faculty account reactivated.",
};

function parseStatus(value: string | undefined): FacultyListStatus | undefined {
  return value === "ACTIVE" || value === "INACTIVE" || value === "SUSPENDED" ? value : undefined;
}

function parseSort(value: string | undefined): FacultyListSort {
  return value === "employeeId" || value === "status" ? value : "name";
}

function parsePageSize(value: string | undefined): FacultyPageSize {
  const parsed = Number(value);
  return facultyPageSizes.includes(parsed as FacultyPageSize) ? (parsed as FacultyPageSize) : 10;
}

export default async function FacultySupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  const access = await getFacultySupportAccess(actor);
  if (!access.canAccess) notFound();
  const params = await searchParams;
  const status = parseStatus(params.status);
  const sort = parseSort(params.sort);
  const pageSize = parsePageSize(params.pageSize);
  const page = Math.max(1, Number(params.page) || 1);
  const result = await listFacultySupportRecords(actor, {
    query: params.q ?? "",
    status,
    sort,
    page,
    pageSize,
  });
  const query = {
    q: params.q ?? "",
    status: status ?? "",
    sort,
    page: String(result.page),
    pageSize: String(result.pageSize),
  };
  const actionQuery = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ""));
  const hasFilters = Boolean(params.q || status || params.sort || params.pageSize);
  const notice = params.notice ? noticeMessages[params.notice] : null;
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    if (status) next.set("status", status);
    next.set("sort", sort);
    next.set("pageSize", String(result.pageSize));
    next.set("page", String(nextPage));
    return `/faculty-support?${next.toString()}`;
  };

  return (
    <AppShell actor={actor} title="Faculty Support">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Delegated Account Support</span>
            <h1>Faculty Support</h1>
            <p>
              View and assist faculty accounts within your authorized scope. Administrator accounts
              and out-of-scope faculty are never listed.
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

        <DataTable
          caption="Faculty support accounts"
          columns={[
            {
              key: "name",
              header: "Full Name",
              render: (item) => (
                <span className="faculty-name">
                  {item.name}
                  <br />
                  <span className="muted">{item.email}</span>
                </span>
              ),
            },
            {
              key: "department",
              header: "Department",
              render: (item) => item.departmentName ?? <span className="muted">—</span>,
            },
            {
              key: "roles",
              header: "Assigned Roles",
              render: (item) =>
                item.rolesVisible ? (
                  item.roles.length ? (
                    item.roles.join(", ")
                  ) : (
                    <span className="muted">Standard Faculty</span>
                  )
                ) : (
                  <span className="muted">—</span>
                ),
            },
            {
              key: "resetDelivery",
              header: "Reset Delivery",
              render: (item) =>
                item.resetDeliveryStatus ? (
                  <span className={`status ${item.resetDeliveryStatus.toLowerCase()}`}>
                    {item.resetDeliveryStatus.replaceAll("_", " ")}
                  </span>
                ) : (
                  <span className="muted">—</span>
                ),
            },
            {
              key: "status",
              header: "Account Status",
              render: (item) => (
                <span className={`status ${item.status.toLowerCase()}`}>
                  {statusLabels[item.status]}
                </span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              className: "faculty-actions-cell",
              render: (item) => (
                <FacultySupportRowActions
                  actions={{
                    resetPassword: resetFacultyPasswordDelegatedAction,
                    resendActivation: resendFacultyActivationSupportAction,
                    suspend: suspendFacultySupportAction,
                    reactivate: reactivateFacultySupportAction,
                  }}
                  faculty={item}
                  query={actionQuery}
                />
              ),
            },
          ]}
          emptyMessage="No faculty accounts are within your delegated support scope."
          label="Faculty support accounts"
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
          recordLabel="faculty account"
          rows={result.items}
          rowKey={(item) => item.id}
          tableClassName="faculty-support-table"
          toolbar={
            <form className="filters faculty-toolbar" role="search">
              <input
                aria-label="Search faculty"
                defaultValue={params.q}
                name="q"
                placeholder="Search name, email, employee ID, or department"
              />
              <select aria-label="Account status" defaultValue={status ?? ""} name="status">
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <select aria-label="Sort by" defaultValue={sort} name="sort">
                <option value="name">Name</option>
                <option value="employeeId">Employee ID</option>
                <option value="status">Status</option>
              </select>
              <select aria-label="Rows per page" defaultValue={String(pageSize)} name="pageSize">
                {facultyPageSizes.map((size) => (
                  <option key={size} value={size}>
                    {size} per page
                  </option>
                ))}
              </select>
              <button className="secondary-button">Apply</button>
              {hasFilters ? (
                <a className="text-button" href="/faculty-support">
                  Reset
                </a>
              ) : null}
            </form>
          }
        />

        <p className="muted faculty-footnote">
          Support actions reuse the existing faculty lifecycle services. Only explicitly authorized
          target accounts can be suspended or reactivated. Administrator-imposed suspensions require
          Administrator reactivation.
        </p>
      </section>
    </AppShell>
  );
}
