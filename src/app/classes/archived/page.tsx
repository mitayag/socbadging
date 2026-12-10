import Link from "next/link";
import { redirect } from "next/navigation";

import { ArchivedClassRowActions } from "@/components/classes/archived-class-row-actions";
import { AppShell } from "@/components/layout/app-shell";
import { DataTable } from "@/components/ui/data-table";
import {
  classPageSizes,
  listArchivedClasses,
  type ArchivedClassSort,
  type ClassPageSize,
} from "@/modules/classes/services/class-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { deleteClassAction, restoreClassAction } from "../actions";

export const dynamic = "force-dynamic";

function parseSort(value: string | undefined): ArchivedClassSort {
  return value === "courseCode" || value === "title" || value === "term" || value === "issuance"
    ? value
    : "updated";
}

function parsePageSize(value: string | undefined): ClassPageSize {
  const parsed = Number(value);
  return classPageSizes.includes(parsed as ClassPageSize) ? (parsed as ClassPageSize) : 5;
}

export default async function ArchivedClassesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  if (actor.role === "STAFF") redirect("/dashboard");
  const params = await searchParams;
  const sort = parseSort(params.sort);
  const pageSize = parsePageSize(params.pageSize);
  const page = Math.max(1, Number(params.page) || 1);
  const result = await listArchivedClasses(
    actor,
    { query: params.q, academicYear: params.academicYear, term: params.term },
    page,
    { pageSize, sort },
  );
  const hasFilters = Boolean(
    params.q || params.academicYear || params.term || params.sort || params.pageSize,
  );
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    if (params.academicYear) next.set("academicYear", params.academicYear);
    if (params.term) next.set("term", params.term);
    next.set("sort", sort);
    next.set("pageSize", String(result.pageSize));
    next.set("page", String(nextPage));
    return `/classes/archived?${next.toString()}`;
  };
  const canManage = actor.role === "FACULTY";

  return (
    <AppShell actor={actor} title="Archived Classes">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Historical Records</span>
            <h1>Archived Classes</h1>
            <p>
              Review archived classes, historical rosters and issued credentials. Restore a class to
              return it to {actor.role === "ADMIN" ? "All Classes" : "My Classes"}.
            </p>
          </div>
          <Link className="secondary-button" href="/classes">
            {actor.role === "ADMIN" ? "All Classes" : "My Classes"}
          </Link>
        </div>
        {params.notice ? (
          <p className="notice" role="status">
            Class {params.notice} successfully.
          </p>
        ) : null}
        {params.error ? (
          <p className="notice error" role="alert">
            {params.error}
          </p>
        ) : null}

        <DataTable
          caption="Archived classes"
          columns={[
            {
              key: "classCode",
              header: "Class Code",
              render: (item) => item.classCode ?? <span className="muted">Unassigned</span>,
            },
            {
              key: "course",
              header: "Course",
              render: (item) => (
                <span>
                  <span className="faculty-name">
                    {item.courseCode} · {item.title}
                  </span>
                </span>
              ),
            },
            { key: "section", header: "Section", render: (item) => item.section },
            {
              key: "term",
              header: "Term / Academic Year",
              render: (item) =>
                item.academicPeriod
                  ? `${item.academicPeriod.term.name} · ${item.academicPeriod.academicYear.label} (${item.academicPeriod.term.calendar.code})`
                  : `${item.term} · ${item.academicYear} (legacy)`,
            },
            {
              key: "owner",
              header: "Faculty Owner",
              render: (item) => item.owner.name,
            },
            {
              key: "issued",
              header: "Issued Badges",
              render: (item) => item._count.badgeIssuances,
            },
            {
              key: "actions",
              header: "Actions",
              className: "faculty-actions-cell",
              render: (item) => (
                <ArchivedClassRowActions
                  actions={{ restore: restoreClassAction, delete: deleteClassAction }}
                  canManage={canManage}
                  classItem={{
                    id: item.id,
                    classCode: item.classCode,
                    courseCode: item.courseCode,
                    title: item.title,
                    section: item.section,
                    issuanceCount: item._count.badgeIssuances,
                  }}
                />
              ),
            },
          ]}
          emptyMessage="No archived classes match these filters."
          label="Archived Classes"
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
          recordLabel="archived class"
          rows={result.items}
          rowKey={(item) => item.id}
          tableClassName="class-table"
          toolbar={
            <form className="filters faculty-toolbar" role="search">
              <input
                aria-label="Search archived classes"
                defaultValue={params.q}
                name="q"
                placeholder="Search class code, course code, title, or section"
              />
              <input
                aria-label="Filter by academic year"
                defaultValue={params.academicYear}
                name="academicYear"
                placeholder="Academic year (2026-2027)"
              />
              <input
                aria-label="Filter by term"
                defaultValue={params.term}
                name="term"
                placeholder="Term"
              />
              <select aria-label="Sort by" defaultValue={sort} name="sort">
                <option value="updated">Recently updated</option>
                <option value="courseCode">Course code</option>
                <option value="title">Title</option>
                <option value="term">Academic year / term</option>
                <option value="issuance">Issued badge count</option>
              </select>
              <select aria-label="Rows per page" defaultValue={String(pageSize)} name="pageSize">
                {classPageSizes.map((size) => (
                  <option key={size} value={size}>
                    {size} per page
                  </option>
                ))}
              </select>
              <button className="secondary-button">Apply</button>
              {hasFilters ? (
                <a className="text-button" href="/classes/archived">
                  Reset
                </a>
              ) : null}
            </form>
          }
        />
      </section>
    </AppShell>
  );
}
