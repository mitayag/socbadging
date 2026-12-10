import Link from "next/link";
import { redirect } from "next/navigation";

import { ClassAcademicPeriodFields } from "@/components/classes/class-academic-period-fields";
import { ClassRowActions } from "@/components/classes/class-row-actions";
import { CourseCombobox } from "@/components/courses/course-combobox";
import { AppShell } from "@/components/layout/app-shell";
import { DataTable } from "@/components/ui/data-table";
import { listClassAcademicPeriodOptions } from "@/modules/academic-catalog/services/academic-period-service";
import { listCourseOptions } from "@/modules/catalog/services/course-service";
import {
  classPageSizes,
  listClasses,
  type ClassPageSize,
  type ClassSort,
} from "@/modules/classes/services/class-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  archiveClassAction,
  createClassAction,
  deleteClassAction,
  editClassAction,
} from "./actions";

export const dynamic = "force-dynamic";

function parseSort(value: string | undefined): ClassSort {
  return value === "courseCode" || value === "title" || value === "status" ? value : "updated";
}

function parsePageSize(value: string | undefined): ClassPageSize {
  const parsed = Number(value);
  return classPageSizes.includes(parsed as ClassPageSize) ? (parsed as ClassPageSize) : 5;
}

const returnKeys = ["q", "sort", "page", "pageSize"] as const;

function HiddenQuery({ params }: { params: Record<string, string | undefined> }) {
  return (
    <>
      {returnKeys.map((key) =>
        params[key] ? <input key={key} name={key} type="hidden" value={params[key]} /> : null,
      )}
    </>
  );
}

export default async function ClassesPage({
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
  const [result, periodOptions, courseOptions] = await Promise.all([
    listClasses(actor, params.q ?? "", page, { pageSize, sort }),
    actor.role === "FACULTY"
      ? listClassAcademicPeriodOptions(actor)
      : Promise.resolve({ years: [], calendars: [], terms: [] }),
    actor.role === "FACULTY" ? listCourseOptions(actor) : Promise.resolve([]),
  ]);
  const hasFilters = Boolean(params.q || params.sort || params.pageSize);
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    next.set("sort", sort);
    next.set("pageSize", String(result.pageSize));
    next.set("page", String(nextPage));
    return `/classes?${next.toString()}`;
  };
  const canManage = actor.role === "FACULTY";

  return (
    <AppShell actor={actor} title="Classes">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Learning Spaces</span>
            <h1>{actor.role === "ADMIN" ? "All Classes" : "My Classes"}</h1>
            <p>
              {actor.role === "ADMIN"
                ? "Inspect active faculty classes across the School of Computing."
                : "Create and maintain your active classes. Archived classes live in Archived Classes."}
            </p>
          </div>
          <Link className="secondary-button" href="/classes/archived">
            Archived Classes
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
        {canManage ? (
          <details className="panel">
            <summary className="panel-summary">Create Class</summary>
            <form action={createClassAction} className="form-grid">
              <HiddenQuery params={params} />
              <label className="field">
                Class Code
                <input maxLength={100} name="classCode" placeholder="e.g. 2018" required />
              </label>
              <CourseCombobox
                className="field combobox-field"
                courses={courseOptions}
                emptyMessage="Course not found. Contact the Administrator to add it to the Course Catalog."
                helperText="Search by Course Code or Course Title. The official title is filled automatically."
                label="Course Code"
                required
                syncInputNames={["title"]}
              />
              <label className="field">
                Course Title
                <input
                  maxLength={191}
                  name="title"
                  placeholder="Populated from the selected Course"
                  readOnly
                  required
                />
              </label>
              <label className="field">
                Section
                <input maxLength={100} name="section" required />
              </label>
              <ClassAcademicPeriodFields
                calendars={periodOptions.calendars}
                mode="create"
                terms={periodOptions.terms}
                years={periodOptions.years}
              />
              <label className="field full">
                Description
                <input maxLength={4000} name="description" />
              </label>
              {courseOptions.length === 0 ? (
                <p className="notice error full" role="alert">
                  No centralized courses are available. An administrator must add a course to the
                  Course Catalog before classes can be created.
                </p>
              ) : null}
              <button className="primary-button form-submit" disabled={courseOptions.length === 0}>
                Create Class
              </button>
            </form>
          </details>
        ) : null}

        <DataTable
          caption="Active classes"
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
              header: "Owner",
              render: (item) => item.owner.name,
            },
            {
              key: "status",
              header: "Status",
              render: (item) => (
                <span className={`status ${item.status.toLowerCase()}`}>{item.status}</span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              className: "faculty-actions-cell",
              render: (item) => (
                <ClassRowActions
                  actions={{
                    edit: editClassAction,
                    archive: archiveClassAction,
                    delete: deleteClassAction,
                  }}
                  canManage={canManage}
                  classItem={{
                    id: item.id,
                    courseId: item.courseId,
                    classCode: item.classCode,
                    courseCode: item.courseCode,
                    title: item.title,
                    section: item.section,
                    term: item.term,
                    academicYear: item.academicYear,
                    academicPeriod: item.academicPeriod
                      ? {
                          id: item.academicPeriod.id,
                          academicYearId: item.academicPeriod.academicYear.id,
                          academicCalendarId: item.academicPeriod.term.calendar.id,
                          academicTermId: item.academicPeriod.term.id,
                        }
                      : null,
                    description: item.description,
                    status: item.status,
                    issuanceCount: item._count.badgeIssuances,
                  }}
                  courseOptions={courseOptions}
                  periodOptions={periodOptions}
                />
              ),
            },
          ]}
          emptyMessage="No active classes match these filters."
          label="Classes"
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
          recordLabel="class"
          rows={result.items}
          rowKey={(item) => item.id}
          tableClassName="class-table"
          toolbar={
            <form className="filters faculty-toolbar" role="search">
              <input
                aria-label="Search classes"
                defaultValue={params.q}
                name="q"
                placeholder="Search class code, course code, title, or section"
              />
              <select aria-label="Sort by" defaultValue={sort} name="sort">
                <option value="updated">Recently updated</option>
                <option value="courseCode">Course code</option>
                <option value="title">Title</option>
                <option value="status">Status</option>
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
                <a className="text-button" href="/classes">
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
