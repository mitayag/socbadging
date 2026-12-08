import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { DataTable } from "@/components/ui/data-table";
import { getAcademicYear } from "@/modules/academic-catalog/services/academic-catalog-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  availabilityAcademicYearAction,
  clearCurrentPeriodAction,
  deletePeriodAction,
  ensurePeriodsAction,
  setCurrentPeriodAction,
  statusPeriodAction,
} from "../actions";

export const dynamic = "force-dynamic";

export default async function AcademicYearDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ academicYearId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const { academicYearId } = await params;
  const query = await searchParams;
  const { year, calendars } = await getAcademicYear(actor, academicYearId);
  const currentByCalendar = new Map(
    calendars.map((calendar) => [calendar.id, calendar.currentPeriodId]),
  );
  const notice = query.notice?.startsWith("periods-")
    ? `Created ${query.notice.slice("periods-".length)} missing academic period(s).`
    : query.notice === "current"
      ? "Current academic period updated for that calendar."
      : query.notice === "current-cleared"
        ? "Current academic period cleared for that calendar."
        : query.notice === "period-status"
          ? "Academic period status updated."
          : query.notice === "period-deleted"
            ? "Academic period deleted."
            : query.notice === "closed"
              ? "Academic year marked unavailable for new class selection."
              : query.notice === "reopened"
                ? "Academic year is available for class selection."
                : null;

  return (
    <AppShell actor={actor} title={year.label}>
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Institutional Catalog · Academic Year</span>
            <h1>{year.label}</h1>
            <p>
              Review the periods created for this academic year and configure each calendar’s
              current period independently.
            </p>
          </div>
          <Link className="secondary-button" href="/academic-years">
            Back to Academic Years
          </Link>
        </div>
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}
        {query.error ? (
          <p className="notice error" role="alert">
            {query.error}
          </p>
        ) : null}

        <section className="panel">
          <h2>Academic Year</h2>
          <dl className="credential-facts">
            <div>
              <dt>Canonical label</dt>
              <dd>{year.label}</dd>
            </div>
            <div>
              <dt>Starting year</dt>
              <dd>{year.startYear}</dd>
            </div>
            <div>
              <dt>Ending year</dt>
              <dd>{year.endYear}</dd>
            </div>
            <div>
              <dt>Availability</dt>
              <dd>
                <span className={`status ${year.available ? "active" : "inactive"}`}>
                  {year.available ? "AVAILABLE" : "UNAVAILABLE"}
                </span>
              </dd>
            </div>
          </dl>
          <div className="faculty-actions">
            <form action={availabilityAcademicYearAction}>
              <input name="academicYearId" type="hidden" value={year.id} />
              <input name="available" type="hidden" value={year.available ? "false" : "true"} />
              <button className="secondary-button">
                {year.available ? "Mark unavailable" : "Mark available"}
              </button>
            </form>
            <form action={ensurePeriodsAction}>
              <input name="academicYearId" type="hidden" value={year.id} />
              <button className="secondary-button">Create missing periods</button>
            </form>
          </div>
        </section>

        <section className="panel">
          <h2>Current period by calendar</h2>
          <dl className="credential-facts">
            {calendars.map((calendar) => {
              const current = year.periods.find((period) => period.id === calendar.currentPeriodId);
              return (
                <div key={calendar.id}>
                  <dt>
                    {calendar.name} ({calendar.code})
                  </dt>
                  <dd>
                    {current
                      ? `${year.label} — ${current.term.name}`
                      : "No current period configured"}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <DataTable
          caption={`Academic periods for ${year.label}`}
          columns={[
            {
              key: "calendar",
              header: "Calendar",
              render: (period) => (
                <span>
                  {period.term.calendar.name} ({period.term.calendar.code})
                </span>
              ),
            },
            { key: "term", header: "Term", render: (period) => period.term.name },
            {
              key: "status",
              header: "Status",
              render: (period) => (
                <span className={`status ${period.status === "OPEN" ? "active" : "inactive"}`}>
                  {period.status}
                </span>
              ),
            },
            {
              key: "current",
              header: "Current",
              render: (period) =>
                currentByCalendar.get(period.term.calendar.id) === period.id ? (
                  <span className="status active">CURRENT</span>
                ) : (
                  <span className="muted">—</span>
                ),
            },
            {
              key: "usage",
              header: "Classes",
              render: (period) => period._count.classes,
            },
            {
              key: "actions",
              header: "Actions",
              className: "faculty-actions-cell",
              render: (period) => {
                const isCurrent = currentByCalendar.get(period.term.calendar.id) === period.id;
                return (
                  <div className="faculty-actions">
                    <ConfirmDialogButton
                      action={setCurrentPeriodAction}
                      confirmLabel="Set Current Period"
                      danger={false}
                      description={`Set ${year.label} — ${period.term.name} as the current period for ${period.term.calendar.name}. The previous current period for that calendar will be replaced atomically.`}
                      disabled={isCurrent || period.status !== "OPEN"}
                      disabledReason={
                        isCurrent
                          ? "This period is already current for its calendar."
                          : period.status !== "OPEN"
                            ? "Only an open period can be current."
                            : undefined
                      }
                      fields={{ academicYearId: year.id, periodId: period.id }}
                      title={`Set ${period.term.name} current?`}
                      triggerLabel={`Set ${period.term.name} current`}
                    />
                    {isCurrent ? (
                      <ConfirmDialogButton
                        action={clearCurrentPeriodAction}
                        confirmLabel="Clear Current Period"
                        danger={false}
                        description={`Clear the current period designation for ${period.term.calendar.name}. Classes are not archived or modified.`}
                        fields={{
                          academicYearId: year.id,
                          calendarId: period.term.calendar.id,
                        }}
                        title={`Clear current period for ${period.term.calendar.name}?`}
                        triggerLabel={`Clear current ${period.term.calendar.name}`}
                      />
                    ) : null}
                    <form action={statusPeriodAction}>
                      <input name="academicYearId" type="hidden" value={year.id} />
                      <input name="periodId" type="hidden" value={period.id} />
                      <input
                        name="status"
                        type="hidden"
                        value={period.status === "OPEN" ? "CLOSED" : "OPEN"}
                      />
                      <button className="secondary-button" disabled={isCurrent}>
                        {period.status === "OPEN" ? "Close" : "Reopen"}
                      </button>
                    </form>
                    <ConfirmDialogButton
                      action={deletePeriodAction}
                      confirmLabel="Delete Period"
                      danger
                      description="Deleting is allowed only when no class references this period and it is not the current period. Class and credential history are never rewritten."
                      disabled={isCurrent || period._count.classes > 0}
                      disabledReason={
                        isCurrent
                          ? "Assign a different current period before deleting this period."
                          : period._count.classes > 0
                            ? "This academic period is referenced by existing classes."
                            : undefined
                      }
                      fields={{ academicYearId: year.id, periodId: period.id }}
                      title={`Delete ${period.term.name}?`}
                      triggerLabel={`Delete ${period.term.name}`}
                    />
                  </div>
                );
              },
            },
          ]}
          emptyMessage="No academic periods exist for this year."
          label="Academic periods"
          recordLabel="academic period"
          rowKey={(period) => period.id}
          rows={year.periods}
        />
      </section>
    </AppShell>
  );
}
