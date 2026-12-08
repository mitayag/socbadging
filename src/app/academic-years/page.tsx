import Link from "next/link";
import { redirect } from "next/navigation";

import { StartYearField } from "@/components/academic-catalog/start-year-field";
import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { DataTable } from "@/components/ui/data-table";
import {
  academicCatalogPageSizes,
  listAcademicYears,
  type AcademicCatalogPageSize,
  type AcademicYearSort,
} from "@/modules/academic-catalog/services/academic-catalog-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  availabilityAcademicYearAction,
  createAcademicYearAction,
  deleteAcademicYearAction,
  updateAcademicYearAction,
} from "./actions";

export const dynamic = "force-dynamic";

const noticeMessages: Record<string, string> = {
  created: "Academic year created successfully.",
  updated: "Academic year updated successfully.",
  closed: "Academic year marked unavailable for new class selection.",
  reopened: "Academic year is available for class selection.",
  deleted: "Academic year deleted.",
};

function parseSort(value: string | undefined): AcademicYearSort {
  return value === "start" || value === "availability" || value === "updated" ? value : "label";
}

function parsePageSize(value: string | undefined): AcademicCatalogPageSize {
  const parsed = Number(value);
  return academicCatalogPageSizes.includes(parsed as AcademicCatalogPageSize)
    ? (parsed as AcademicCatalogPageSize)
    : 10;
}

function periodUsage(periods: Array<{ _count: { classes: number } }>) {
  return periods.reduce((total, period) => total + period._count.classes, 0);
}

export default async function AcademicYearsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const params = await searchParams;
  const sort = parseSort(params.sort);
  const pageSize = parsePageSize(params.pageSize);
  const page = Math.max(1, Number(params.page) || 1);
  const available =
    params.available === "true" ? true : params.available === "false" ? false : undefined;
  const result = await listAcademicYears(actor, {
    query: params.q ?? "",
    available,
    sort,
    page,
    pageSize,
  });
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    if (available !== undefined) next.set("available", String(available));
    next.set("sort", sort);
    next.set("pageSize", String(result.pageSize));
    next.set("page", String(nextPage));
    return `/academic-years?${next.toString()}`;
  };

  return (
    <AppShell actor={actor} title="Academic Years">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Institutional Catalog</span>
            <h1>Academic Years</h1>
            <p>
              Define consecutive academic years and manage the periods available to classes.
              Undergraduate semesters and Graduate School trimesters remain independent.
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
          <summary className="panel-summary">Add Academic Year</summary>
          <form action={createAcademicYearAction} className="form-grid">
            <StartYearField />
            <button className="primary-button form-submit">Add Academic Year</button>
          </form>
        </details>

        <form className="filters">
          <input name="q" defaultValue={params.q} placeholder="Search academic year" />
          <select
            aria-label="Filter by availability"
            name="available"
            defaultValue={params.available ?? ""}
          >
            <option value="">All availability</option>
            <option value="true">Available</option>
            <option value="false">Unavailable</option>
          </select>
          <select aria-label="Sort academic years" name="sort" defaultValue={sort}>
            <option value="label">Sort: Year</option>
            <option value="start">Sort: Starting Year</option>
            <option value="availability">Sort: Availability</option>
            <option value="updated">Sort: Recently Updated</option>
          </select>
          <select
            aria-label="Academic years per page"
            name="pageSize"
            defaultValue={String(pageSize)}
          >
            {academicCatalogPageSizes.map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
          <button className="secondary-button">Filter</button>
        </form>

        <DataTable
          caption="Academic years"
          columns={[
            {
              key: "label",
              header: "Academic Year",
              render: (row) => (
                <div>
                  <strong>{row.label}</strong>
                  <p className="muted">
                    {row.startYear} to {row.endYear}
                  </p>
                </div>
              ),
            },
            {
              key: "periods",
              header: "Periods / Classes",
              render: (row) => (
                <span className="muted">
                  {row._count.periods} periods · {periodUsage(row.periods)} classes
                </span>
              ),
            },
            {
              key: "availability",
              header: "Availability",
              render: (row) => (
                <span className={`status ${row.available ? "active" : "inactive"}`}>
                  {row.available ? "AVAILABLE" : "UNAVAILABLE"}
                </span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              className: "faculty-actions-cell",
              render: (row) => {
                const classCount = periodUsage(row.periods);
                return (
                  <div className="faculty-actions">
                    <Link className="text-button" href={`/academic-years/${row.id}`}>
                      View details
                    </Link>
                    <details>
                      <summary className="text-button">Edit</summary>
                      <form action={updateAcademicYearAction} className="form-grid">
                        <input name="academicYearId" type="hidden" value={row.id} />
                        <StartYearField defaultValue={String(row.startYear)} />
                        <button className="secondary-button form-submit">Save Academic Year</button>
                      </form>
                    </details>
                    <form action={availabilityAcademicYearAction}>
                      <input name="academicYearId" type="hidden" value={row.id} />
                      <input
                        name="available"
                        type="hidden"
                        value={row.available ? "false" : "true"}
                      />
                      <button className="secondary-button">
                        {row.available ? "Mark unavailable" : "Mark available"}
                      </button>
                    </form>
                    <ConfirmDialogButton
                      action={deleteAcademicYearAction}
                      confirmLabel="Delete Academic Year"
                      danger
                      description="Deleting is allowed only when no class references this academic year and it has no current period. Historical records are never rewritten."
                      disabled={classCount > 0}
                      disabledReason={
                        classCount > 0
                          ? "This academic year is referenced by existing classes."
                          : undefined
                      }
                      fields={{ academicYearId: row.id }}
                      title={`Delete ${row.label}?`}
                      triggerLabel={`Delete ${row.label}`}
                    />
                  </div>
                );
              },
            },
          ]}
          emptyMessage="No academic years match these filters."
          label="Academic years"
          nextHref={result.hasNext ? pageHref(result.page + 1) : undefined}
          pagination={{ ...result, totalPages: result.pageCount }}
          previousHref={result.hasPrevious ? pageHref(result.page - 1) : undefined}
          recordLabel="academic year"
          rowKey={(row) => row.id}
          rows={result.items}
        />
      </section>
    </AppShell>
  );
}
