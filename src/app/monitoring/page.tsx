import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { hasPermission } from "@/modules/access/services/faculty-permission-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { listCourseOptions } from "@/modules/catalog/services/course-service";
import {
  getMonitoringReport,
  listApprovedBadgeOptions,
  listRequiredBadgeMappings,
  type MonitoringFilters,
  type MonitoringStatus,
} from "@/modules/monitoring/services/monitoring-service";

import { createMappingAction, reasonAction } from "./actions";

export const dynamic = "force-dynamic";

const statuses: MonitoringStatus[] = [
  "ISSUED",
  "OUTSTANDING",
  "OVERDUE",
  "NOT_YET_DUE",
  "BADGE_NOT_ASSIGNED",
  "NO_ELIGIBLE_STUDENTS",
  "EXEMPT",
];

function parseFilters(query: Record<string, string | undefined>): MonitoringFilters {
  const status = statuses.includes(query.status as MonitoringStatus)
    ? (query.status as MonitoringStatus)
    : undefined;
  return {
    query: query.q,
    academicYear: query.academicYear,
    term: query.term,
    gradingPeriod: query.gradingPeriod,
    departmentId: query.departmentId,
    facultyId: query.facultyId,
    courseId: query.courseId,
    classId: query.classId,
    badgeDefinitionId: query.badgeDefinitionId,
    status,
    mode: query.mode === "never" ? "never" : "requested",
    page: Math.max(1, Number(query.page) || 1),
    pageSize: Math.min(100, Math.max(5, Number(query.pageSize) || 25)),
  };
}

function href(filters: MonitoringFilters, overrides: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) params.delete(key);
    else params.set(key, value);
  }
  return `/monitoring?${params.toString()}`;
}

export default async function MonitoringPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  const query = await searchParams;
  const filters = parseFilters(query);
  const admin = actor.role === "ADMIN";
  const pageTitle = admin ? "Badge Issuance Monitoring" : "My Badge Issuance Monitoring";
  let report: Awaited<ReturnType<typeof getMonitoringReport>>;
  try {
    report = await getMonitoringReport(actor, filters);
  } catch (error) {
    return (
      <AppShell actor={actor} title={pageTitle}>
        <section className="workspace-page">
          <div className="page-heading">
            <div>
              <span className="eyebrow">Compliance</span>
              <h1>{pageTitle}</h1>
            </div>
          </div>
          <p className="notice error" role="alert">
            {error instanceof Error ? error.message : "Monitoring access is unavailable."}
          </p>
          <Link className="secondary-button" href="/dashboard">
            Back to Dashboard
          </Link>
        </section>
      </AppShell>
    );
  }
  const canRemind = admin || (await hasPermission(actor, "monitoring.remind"));
  const [courses, badges, mappings] = admin
    ? await Promise.all([
        listCourseOptions(actor),
        listApprovedBadgeOptions(actor),
        listRequiredBadgeMappings(actor),
      ])
    : [[], [], []];
  const showStudents =
    Boolean(filters.classId || filters.badgeDefinitionId || filters.mode === "never") ||
    Boolean(filters.query);
  const exportQuery = new URLSearchParams();
  if (filters.query) exportQuery.set("q", filters.query);
  if (filters.academicYear) exportQuery.set("academicYear", filters.academicYear);
  if (filters.term) exportQuery.set("term", filters.term);
  if (filters.gradingPeriod) exportQuery.set("gradingPeriod", filters.gradingPeriod);
  if (filters.departmentId) exportQuery.set("departmentId", filters.departmentId);
  if (filters.facultyId) exportQuery.set("facultyId", filters.facultyId);
  if (filters.courseId) exportQuery.set("courseId", filters.courseId);
  if (filters.classId) exportQuery.set("classId", filters.classId);
  if (filters.badgeDefinitionId) exportQuery.set("badgeDefinitionId", filters.badgeDefinitionId);
  if (filters.status) exportQuery.set("status", filters.status);
  if (filters.mode === "never") exportQuery.set("mode", "never");
  const exportBase = `/api/monitoring/export?${exportQuery.toString()}`;

  return (
    <AppShell actor={actor} title="Badge Issuance Monitoring">
      <section className="workspace-page monitoring-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Compliance</span>
            <h1>Badge Issuance Monitoring</h1>
            <p>
              Required badge coverage, outstanding students, deadlines and scoped reports.
              Eligibility is reported as unknown where the institution has not recorded it.
            </p>
          </div>
          <div className="inline-actions">
            <a className="secondary-button" href={`${exportBase}&format=csv`}>
              Export CSV
            </a>
            <a className="secondary-button" href={`${exportBase}&format=xlsx`}>
              Export XLSX
            </a>
          </div>
        </div>
        {query.notice === "mapping-saved" ? (
          <p className="notice" role="status">
            Required badge saved.
          </p>
        ) : null}
        {query.notice === "reason-saved" ? (
          <p className="notice" role="status">
            Non-issuance reason recorded.
          </p>
        ) : null}
        {query.notice === "reminders-queued" ? (
          <p className="notice" role="status">
            {query.count ?? "0"} manual reminder{(query.count ?? "0") === "1" ? "" : "s"} queued for
            isolated delivery.
          </p>
        ) : null}
        {query.error ? (
          <p className="notice error" role="alert">
            {query.error}
          </p>
        ) : null}

        {admin ? (
          <details className="panel">
            <summary className="panel-summary">Configure Required Badge</summary>
            <p className="muted">
              Only explicitly configured badges are mandatory. Approved library badges are not
              automatically required.
            </p>
            <form action={createMappingAction} className="form-grid">
              <label className="field">
                Course
                <select name="courseId" required>
                  <option value="">Select course</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} · {course.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Approved Badge
                <select name="badgeDefinitionId" required>
                  <option value="">Select approved badge</option>
                  {badges.map((badge) => (
                    <option key={badge.id} value={badge.id}>
                      {badge.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Academic Term
                <input name="term" placeholder="e.g. First Semester" />
              </label>
              <label className="field">
                Grading Period
                <input name="gradingPeriod" placeholder="Prelim, Midterm, Final" required />
              </label>
              <label className="field">
                Issuance Deadline (optional)
                <input name="deadlineAt" type="datetime-local" />
              </label>
              <button className="primary-button form-submit">Save Required Badge</button>
            </form>
            {mappings.length ? (
              <div className="data-table-scroll" role="region" tabIndex={0}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">Badge</th>
                      <th scope="col">Term</th>
                      <th scope="col">Period</th>
                      <th scope="col">Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mappings.map((mapping) => (
                      <tr key={mapping.id}>
                        <td>
                          {mapping.course.code} · {mapping.course.title}
                        </td>
                        <td>{mapping.badgeDefinition.name}</td>
                        <td>{mapping.term ?? "Any"}</td>
                        <td>{mapping.gradingPeriod}</td>
                        <td>
                          {mapping.deadlineAt
                            ? mapping.deadlineAt.toISOString().slice(0, 10)
                            : "Not configured"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </details>
        ) : null}

        <section className="stat-grid monitoring-cards" aria-label="Monitoring summary">
          {admin ? (
            <>
              <article className="stat-card">
                <span>Monitored Classes</span>
                <strong>{report.dashboard.monitoredClasses}</strong>
              </article>
              <article className="stat-card">
                <span>Zero-issuance Classes</span>
                <strong>{report.dashboard.zeroIssuanceClasses}</strong>
              </article>
              <article className="stat-card">
                <span>Outstanding</span>
                <strong>{report.dashboard.outstandingClasses}</strong>
              </article>
              <article className="stat-card">
                <span>Overdue</span>
                <strong>{report.dashboard.overdueClasses}</strong>
              </article>
              <article className="stat-card">
                <span>Badge Not Assigned</span>
                <strong>{report.dashboard.unassignedBadges}</strong>
              </article>
              <article className="stat-card">
                <span>Coverage</span>
                <strong>{report.dashboard.coverage}%</strong>
              </article>
            </>
          ) : (
            <>
              <article className="stat-card">
                <span>My Classes</span>
                <strong>{report.dashboard.monitoredClasses}</strong>
              </article>
              <article className="stat-card">
                <span>Active Enrolled Students</span>
                <strong>{report.dashboard.activeEnrolledStudents}</strong>
              </article>
              <article className="stat-card">
                <span>Assigned Badges</span>
                <strong>{report.dashboard.assignedBadges}</strong>
              </article>
              <article className="stat-card">
                <span>Issued Credentials</span>
                <strong>{report.dashboard.issuedCredentials}</strong>
              </article>
              <article className="stat-card">
                <span>Students Without Issued Badges</span>
                <strong>{report.dashboard.studentsWithoutIssued}</strong>
              </article>
              <article className="stat-card">
                <span>Classes Without Badge Issuance</span>
                <strong>{report.dashboard.classesWithoutIssuance}</strong>
              </article>
              <article className="stat-card">
                <span>Classes Without Assigned Badges</span>
                <strong>{report.dashboard.classesWithoutAssignedBadges}</strong>
              </article>
              <article className="stat-card">
                <span>Badge Coverage</span>
                <strong>{report.dashboard.coverage}%</strong>
              </article>
            </>
          )}
        </section>

        <form className="filters monitoring-filters" method="get">
          <input
            defaultValue={filters.query}
            name="q"
            placeholder="Faculty, course, badge or student"
          />
          <input
            defaultValue={filters.academicYear}
            name="academicYear"
            placeholder="Academic year"
          />
          <input defaultValue={filters.term} name="term" placeholder="Term" />
          <input
            defaultValue={filters.gradingPeriod}
            name="gradingPeriod"
            placeholder="Grading period"
          />
          <select
            aria-label="Filter monitoring by status"
            defaultValue={filters.status ?? ""}
            name="status"
          >
            <option value="">All statuses</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {status.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <button className="secondary-button">Apply Filters</button>
          <Link className="secondary-button" href="/monitoring">
            Clear
          </Link>
        </form>
        <div className="table-meta">
          <span>
            {report.total} required badge rows · Page {report.page} of {report.totalPages}
          </span>
          <div className="inline-actions">
            <Link className="secondary-button" href={href(filters, { mode: "never", page: "1" })}>
              Students with no badges
            </Link>
            {report.page > 1 ? (
              <Link
                className="secondary-button"
                href={href(filters, { page: String(report.page - 1) })}
              >
                Previous
              </Link>
            ) : null}
            {report.page < report.totalPages ? (
              <Link
                className="secondary-button"
                href={href(filters, { page: String(report.page + 1) })}
              >
                Next
              </Link>
            ) : null}
          </div>
        </div>

        {report.rows.length ? (
          <form action="/monitoring/remind" method="get">
            <div className="data-table-scroll" role="region" tabIndex={0}>
              <table className="data-table monitoring-table">
                <thead>
                  <tr>
                    {canRemind ? <th scope="col">Remind</th> : null}
                    <th scope="col">Faculty</th>
                    <th scope="col">Department</th>
                    <th scope="col">Course / Section</th>
                    <th scope="col">Term</th>
                    <th scope="col">Period</th>
                    <th scope="col">Required Badge</th>
                    <th scope="col">Enrolled</th>
                    <th scope="col">Issued</th>
                    <th scope="col">Not Issued</th>
                    <th scope="col">Coverage</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={`${row.mappingId}-${row.classId}`}>
                      {canRemind ? (
                        <td>
                          {["BADGE_NOT_ASSIGNED", "OUTSTANDING", "OVERDUE", "NOT_YET_DUE"].includes(
                            row.status,
                          ) && row.notIssued > 0 ? (
                            <input
                              aria-label={`Remind ${row.facultyName} for ${row.badgeName}`}
                              name="keys"
                              type="checkbox"
                              value={`${row.classId}|${row.badgeDefinitionId}`}
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                      ) : null}
                      <td>{row.facultyName}</td>
                      <td>{row.departmentName}</td>
                      <td>
                        {row.courseCode} · {row.courseTitle} · {row.section}
                      </td>
                      <td>
                        {row.term} · {row.academicYear}
                      </td>
                      <td>{row.gradingPeriod}</td>
                      <td>{row.badgeName}</td>
                      <td>{row.enrolled}</td>
                      <td>{row.issued}</td>
                      <td>
                        <Link
                          href={href(filters, {
                            classId: row.classId,
                            badgeDefinitionId: row.badgeDefinitionId,
                          })}
                        >
                          {row.notIssued}
                        </Link>
                      </td>
                      <td>{row.coverage}%</td>
                      <td>{row.status.replaceAll("_", " ")}</td>
                      <td>
                        <div className="inline-actions">
                          <Link
                            className="text-button"
                            href={href(filters, {
                              classId: row.classId,
                              badgeDefinitionId: row.badgeDefinitionId,
                            })}
                          >
                            Students
                          </Link>
                          {canRemind &&
                          ["BADGE_NOT_ASSIGNED", "OUTSTANDING", "OVERDUE", "NOT_YET_DUE"].includes(
                            row.status,
                          ) &&
                          row.notIssued > 0 ? (
                            <Link
                              className="text-button"
                              href={`/monitoring/remind?keys=${encodeURIComponent(`${row.classId}|${row.badgeDefinitionId}`)}`}
                            >
                              Remind
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canRemind ? (
              <div className="table-meta">
                <span>Select one or more requirements, then review recipients before sending.</span>
                <button className="primary-button" type="submit">
                  Review Reminder for Selected
                </button>
              </div>
            ) : null}
          </form>
        ) : (
          <div className="empty-state">No required badge rows match these filters.</div>
        )}

        {showStudents ? (
          <section className="panel">
            <h2>{filters.mode === "never" ? "Students With No Badges" : "Students Not Issued"}</h2>
            <p className="muted">
              Eligibility is unknown unless recorded. Counts are not a finding of faculty
              noncompliance.
            </p>
            {(filters.mode === "never" ? report.studentsWithNoBadges : report.students).length ? (
              <div className="data-table-scroll" role="region" tabIndex={0}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Student ID</th>
                      <th scope="col">Student Name</th>
                      <th scope="col">Faculty</th>
                      <th scope="col">Department</th>
                      <th scope="col">Subject / Section</th>
                      <th scope="col">Badge</th>
                      <th scope="col">Period</th>
                      <th scope="col">Status</th>
                      <th scope="col">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(filters.mode === "never" ? report.studentsWithNoBadges : report.students).map(
                      (student) => (
                        <tr
                          key={`${student.classId}-${student.studentId}-${student.badgeDefinitionId}`}
                        >
                          <td>{student.studentNumber}</td>
                          <td>{student.studentName}</td>
                          <td>{student.facultyName}</td>
                          <td>{student.departmentName}</td>
                          <td>
                            {student.courseCode} · {student.section}
                          </td>
                          <td>{student.badgeName}</td>
                          <td>{student.gradingPeriod}</td>
                          <td>{student.issuanceStatus.replaceAll("_", " ")}</td>
                          <td>
                            {student.badgeDefinitionId ? (
                              <form action={reasonAction} className="monitoring-reason-form">
                                <input name="classId" type="hidden" value={student.classId} />
                                <input name="studentId" type="hidden" value={student.studentId} />
                                <input
                                  name="badgeDefinitionId"
                                  type="hidden"
                                  value={student.badgeDefinitionId}
                                />
                                <select defaultValue={student.reason ?? ""} name="category">
                                  <option value="">No reason</option>
                                  <option value="NOT_ELIGIBLE">Not eligible</option>
                                  <option value="EXEMPT">Exempt</option>
                                  <option value="INCOMPLETE">Incomplete</option>
                                  <option value="TRANSFER">Transferred</option>
                                  <option value="WITHDRAWN">Withdrawn</option>
                                  <option value="OTHER">Other</option>
                                </select>
                                <button className="secondary-button">Save</button>
                              </form>
                            ) : (
                              (student.reason ?? "—")
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No outstanding students match this report.</div>
            )}
          </section>
        ) : null}
      </section>
    </AppShell>
  );
}
