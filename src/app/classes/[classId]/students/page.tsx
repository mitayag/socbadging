import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getClassTabs } from "@/components/layout/navigation";
import { ImportWizard } from "@/components/rosters/import-wizard";
import { RosterTable } from "@/components/rosters/roster-table";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  getClassWorkspace,
  getRosterPortalStatusSummary,
  listRoster,
  rosterPageSizes,
  type RosterPageSize,
  type RosterSort,
} from "@/modules/rosters/services/roster-service";
import {
  studentPortalStatusOrder,
  type StudentPortalStatus,
} from "@/modules/student/services/student-portal-status";
import {
  addStudentAction,
  bulkEnrollmentAction,
  commitImportAction,
  editStudentAction,
  enrollmentAction,
  resendWelcomeAction,
} from "./actions";
import {
  directStudentPasswordResetAction,
  sendStudentPasswordResetLinkAction,
} from "@/app/students/password-actions";

export const dynamic = "force-dynamic";

function parseSort(value: string | undefined): RosterSort {
  return value === "studentNumber" || value === "status" ? value : "name";
}

function parsePageSize(value: string | undefined): RosterPageSize {
  const parsed = Number(value);
  return rosterPageSizes.includes(parsed as RosterPageSize) ? (parsed as RosterPageSize) : 5;
}

const portalStatusLabels: Record<StudentPortalStatus, string> = {
  ACTIVE: "Active",
  PENDING_ACTIVATION: "Pending Activation",
  ACTIVATION_EXPIRED: "Activation Expired",
  DISABLED: "Disabled",
  NO_PORTAL_ACCOUNT: "No Portal Account",
  UNKNOWN_ACTIVATION_HISTORY: "Unknown Activation History",
};

function parsePortalStatus(value: string | undefined): StudentPortalStatus | undefined {
  return studentPortalStatusOrder.includes(value as StudentPortalStatus)
    ? (value as StudentPortalStatus)
    : undefined;
}

export default async function StudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  if (actor.role === "STAFF") redirect("/dashboard");
  const classId = (await params).classId;
  const query = await searchParams;
  const sort = parseSort(query.sort);
  const pageSize = parsePageSize(query.pageSize);
  const portalStatus = parsePortalStatus(query.portalStatus);
  const page = Math.max(1, Number(query.page) || 1);
  const [item, roster, portalSummary] = await Promise.all([
    getClassWorkspace(actor, classId),
    listRoster(actor, classId, query.q ?? "", "ACTIVE", page, {
      pageSize,
      sort,
      portalStatus,
    }),
    getRosterPortalStatusSummary(actor, classId),
  ]);
  const canManage = actor.role === "FACULTY";
  const hasFilters = Boolean(query.q || query.sort || query.pageSize || portalStatus);
  const actionQuery = Object.fromEntries(
    Object.entries({
      q: query.q ?? "",
      sort,
      portalStatus: portalStatus ?? "",
      page: String(roster.page),
      pageSize: String(roster.pageSize),
    }).filter(([, value]) => value !== ""),
  );
  const noticeMessages: Record<string, string> = {
    added: "Roster student added successfully.",
    updated: "Roster student updated successfully.",
    removed: "Roster student removed successfully.",
    restored: "Roster enrollment restored successfully.",
    imported: "Roster imported successfully.",
    "password-reset": "Student password reset. They must choose a new password at next sign-in.",
    "reset-link-sent":
      "Password reset link requested. Delivery is not confirmed until the mail provider accepts it.",
    "reset-link-created-email-unavailable":
      "Reset link created, but email delivery is unavailable. Try resending later.",
    "rate-limited": "Too many reset requests. Try again later.",
  };
  const bulkSummary = ["removed", "restored", "resent", "skipped", "failed"].some(
    (key) => query[key] !== undefined,
  )
    ? {
        removed: Number(query.removed) || 0,
        restored: Number(query.restored) || 0,
        resent: Number(query.resent) || 0,
        skipped: Number(query.skipped) || 0,
        failed: Number(query.failed) || 0,
      }
    : null;
  const isBulkNotice = query.notice?.startsWith("bulk-") ?? false;
  const notice =
    query.notice && !isBulkNotice
      ? (noticeMessages[query.notice] ?? `Roster ${query.notice} successfully.`)
      : null;
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams();
    if (query.q) next.set("q", query.q);
    if (portalStatus) next.set("portalStatus", portalStatus);
    next.set("sort", sort);
    next.set("pageSize", String(roster.pageSize));
    next.set("page", String(nextPage));
    return `/classes/${encodeURIComponent(classId)}/students?${next.toString()}`;
  };

  return (
    <AppShell actor={actor} title={item.courseCode}>
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">
              {item.classCode ?? "No class code"} · {item.courseCode} · {item.section}
            </span>
            <h1>{item.title}</h1>
            <p>
              {item.term} · {item.academicYear}
            </p>
          </div>
        </div>
        <nav aria-label="Class Navigation" className="class-tabs">
          {getClassTabs(classId, "students").map((tab) => (
            <Link className={tab.active ? "active" : undefined} href={tab.href} key={tab.href}>
              {tab.label}
            </Link>
          ))}
        </nav>
        {query.error ? (
          <p className="form-error" role="alert">
            {query.error}
          </p>
        ) : null}
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}
        {canManage ? (
          <>
            <details className="panel">
              <summary className="panel-summary">Add One Student</summary>
              <form action={addStudentAction} className="form-grid">
                <input name="classId" type="hidden" value={classId} />
                <label className="field">
                  Student Number
                  <input maxLength={100} name="studentNumber" required />
                </label>
                <label className="field">
                  First Name
                  <input maxLength={191} name="firstName" required />
                </label>
                <label className="field">
                  Last Name
                  <input maxLength={191} name="lastName" required />
                </label>
                <label className="field">
                  Email
                  <input name="email" required type="email" />
                </label>
                <button className="primary-button form-submit">Add Student</button>
              </form>
            </details>
            <details className="panel">
              <summary className="panel-summary">Import CSV or XLSX</summary>
              <ImportWizard classId={classId} commitAction={commitImportAction} />
            </details>
          </>
        ) : null}

        <form className="filters faculty-toolbar" role="search">
          <input
            aria-label="Search roster"
            defaultValue={query.q}
            name="q"
            placeholder="Search student number, name, or email"
          />
          <select aria-label="Portal status" defaultValue={portalStatus ?? ""} name="portalStatus">
            <option value="">All Portal Statuses</option>
            {studentPortalStatusOrder.map((value) => (
              <option key={value} value={value}>
                {portalStatusLabels[value]}
              </option>
            ))}
          </select>
          <select aria-label="Sort by" defaultValue={sort} name="sort">
            <option value="name">Name</option>
            <option value="studentNumber">Student Number</option>
          </select>
          <select aria-label="Rows per page" defaultValue={String(pageSize)} name="pageSize">
            {rosterPageSizes.map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
          <button className="secondary-button">Apply</button>
          <a
            className="secondary-button export-link"
            href={`/api/classes/${classId}/roster/export`}
          >
            Export CSV
          </a>
          {hasFilters ? (
            <a className="text-button" href={`/classes/${classId}/students`}>
              Reset
            </a>
          ) : null}
        </form>
        <RosterTable
          actions={{
            edit: editStudentAction,
            status: enrollmentAction,
            resetPassword: directStudentPasswordResetAction,
            sendResetLink: sendStudentPasswordResetLinkAction,
            resendWelcome: resendWelcomeAction,
          }}
          bulkAction={bulkEnrollmentAction}
          canManage={canManage}
          classId={classId}
          nextHref={roster.hasNext ? pageHref(roster.page + 1) : undefined}
          pagination={{
            page: roster.page,
            pageSize: roster.pageSize,
            total: roster.total,
            totalPages: roster.pageCount,
            hasNext: roster.hasNext,
            hasPrevious: roster.hasPrevious,
          }}
          previousHref={roster.hasPrevious ? pageHref(roster.page - 1) : undefined}
          query={{
            ...actionQuery,
            courseLabel: `${item.courseCode} · ${item.title}`,
            section: item.section,
          }}
          rows={roster.items.map((row) => ({
            id: row.student.id,
            studentNumber: row.student.studentNumber,
            firstName: row.student.firstName,
            lastName: row.student.lastName,
            email: row.student.email,
            enrollmentStatus: row.enrollmentStatus,
            portal: row.portal,
          }))}
          portalSummary={portalSummary}
          summary={bulkSummary}
        />
      </section>
    </AppShell>
  );
}
