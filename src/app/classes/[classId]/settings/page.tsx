import Link from "next/link";
import { redirect } from "next/navigation";

import { CourseCombobox } from "@/components/courses/course-combobox";
import { AppShell } from "@/components/layout/app-shell";
import { getClassTabs } from "@/components/layout/navigation";
import { listCourseOptions } from "@/modules/catalog/services/course-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { prisma } from "@/platform/db/prisma";
import { getClassWorkspace } from "@/modules/rosters/services/roster-service";
import { mapCourseAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ClassSettingsPage({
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

  const { classId } = await params;
  const query = await searchParams;
  const [item, courses, classRecord] = await Promise.all([
    getClassWorkspace(actor, classId),
    listCourseOptions(actor),
    prisma.class.findUnique({ where: { id: classId }, select: { courseId: true } }),
  ]);
  const canChangeAssociation = actor.role === "ADMIN" || !classRecord?.courseId;

  return (
    <AppShell actor={actor} title={item.courseCode}>
      <section className="workspace-page narrow">
        <div className="page-heading">
          <div>
            <span className="eyebrow">
              {item.classCode ?? "No class code"} · {item.courseCode} · {item.section}
            </span>
            <h1>Class Settings</h1>
            <p>Review this class’s current configuration.</p>
          </div>
        </div>
        <nav aria-label="Class Navigation" className="class-tabs">
          {getClassTabs(classId, "settings").map((tab) => (
            <Link className={tab.active ? "active" : undefined} href={tab.href} key={tab.href}>
              {tab.label}
            </Link>
          ))}
        </nav>
        {query.notice === "mapped" ? (
          <p className="notice" role="status">
            Course mapping updated.
          </p>
        ) : null}
        {query.error ? (
          <p className="notice error" role="alert">
            {query.error}
          </p>
        ) : null}
        <section className="panel">
          <h2>Standardized Course</h2>
          <p className="muted">
            Mapping this class to a catalog course enables shared, approved badges for the course.
          </p>
          <form action={mapCourseAction} className="form-grid">
            <input name="classId" type="hidden" value={classId} />
            <CourseCombobox
              className="field full combobox-field"
              courses={courses}
              defaultValue={classRecord?.courseId ?? ""}
              disabled={!canChangeAssociation}
              helperText={
                canChangeAssociation
                  ? "Map a legacy class to its authoritative centralized course, or unmap it only where safe."
                  : "This class is already mapped. Only an administrator can change its centralized course association."
              }
              label="Catalog Course"
              optional={canChangeAssociation}
              optionalLabel="Unmapped (legacy)"
            />
            <button className="secondary-button form-submit" disabled={!canChangeAssociation}>
              Save Course Mapping
            </button>
          </form>
        </section>
        <section className="panel credential-panel">
          <h2>{item.title}</h2>
          <dl className="credential-facts">
            <div>
              <dt>Class Code</dt>
              <dd>{item.classCode ?? "Unassigned (legacy)"}</dd>
            </div>
            <div>
              <dt>Course Code</dt>
              <dd>{item.courseCode}</dd>
            </div>
            <div>
              <dt>Course Title</dt>
              <dd>{item.title}</dd>
            </div>
            <div>
              <dt>Academic Calendar</dt>
              <dd>{item.academicPeriod?.term.calendar.name ?? "Legacy / unresolved"}</dd>
            </div>
            <div>
              <dt>Term</dt>
              <dd>{item.academicPeriod?.term.name ?? item.term}</dd>
            </div>
            <div>
              <dt>Academic Year</dt>
              <dd>{item.academicPeriod?.academicYear.label ?? item.academicYear}</dd>
            </div>
            <div>
              <dt>Period Status</dt>
              <dd>
                {item.academicPeriod
                  ? item.academicPeriod.status
                  : "Legacy values preserved — assign a catalog period to resolve"}
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className={`status ${item.status.toLowerCase()}`}>{item.status}</span>
              </dd>
            </div>
            {item.description ? (
              <div>
                <dt>Description</dt>
                <dd>{item.description}</dd>
              </div>
            ) : null}
          </dl>
          {actor.role === "FACULTY" ? (
            <p className="muted">
              To update class details or status, use the existing class management controls.
            </p>
          ) : (
            <p className="muted">Administrator inspection is read-only.</p>
          )}
          <Link className="secondary-button export-link" href="/classes">
            Back to Classes
          </Link>
        </section>
      </section>
    </AppShell>
  );
}
