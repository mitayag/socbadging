import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { DataTable } from "@/components/ui/data-table";
import { listAcademicCalendars } from "@/modules/academic-catalog/services/academic-catalog-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  availabilityCalendarAction,
  availabilityTermAction,
  createCalendarAction,
  createTermAction,
  seedAcademicCatalogAction,
  updateTermAction,
} from "./actions";

export const dynamic = "force-dynamic";

const noticeMessages: Record<string, string> = {
  calendar: "Academic calendar created.",
  "calendar-available": "Academic calendar is available.",
  "calendar-unavailable": "Academic calendar is unavailable for new selection.",
  term: "Academic term created and periods prepared for every academic year.",
  "term-updated": "Academic term updated.",
  "term-available": "Academic term is available.",
  "term-unavailable": "Academic term is unavailable for new selection.",
  seeded: "Supported calendar and term definitions are initialized.",
};

function classUsage(periods: Array<{ _count: { classes: number } }>) {
  return periods.reduce((total, period) => total + period._count.classes, 0);
}

export default async function AcademicTermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "ADMIN") redirect("/dashboard");
  const params = await searchParams;
  const calendars = await listAcademicCalendars(actor);
  const terms = calendars.flatMap((calendar) =>
    calendar.terms.map((term) => ({
      ...term,
      calendarName: calendar.name,
      calendarCode: calendar.code,
    })),
  );

  return (
    <AppShell actor={actor} title="Academic Terms">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Institutional Catalog</span>
            <h1>Academic Terms &amp; Calendars</h1>
            <p>
              Manage semestral and trimestral definitions. Summer / Midyear is optional and
              unavailable by default. Current periods are configured independently per calendar.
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

        <section className="panel">
          <h2>Supported definitions</h2>
          <p className="muted">
            This idempotent initialization restores the canonical SEMESTRAL and TRIMESTRAL
            definitions without designating a current period or changing classes.
          </p>
          <form action={seedAcademicCatalogAction}>
            <button className="secondary-button">Initialize supported definitions</button>
          </form>
        </section>

        <details className="panel">
          <summary className="panel-summary">Add Academic Calendar</summary>
          <form action={createCalendarAction} className="form-grid">
            <label className="field">
              Calendar Identifier
              <input maxLength={32} name="code" placeholder="SEMESTRAL" required />
            </label>
            <label className="field">
              Calendar Name
              <input maxLength={100} name="name" placeholder="Semestral" required />
            </label>
            <button className="primary-button form-submit">Add Academic Calendar</button>
          </form>
        </details>

        <details className="panel">
          <summary className="panel-summary">Add Academic Term</summary>
          <form action={createTermAction} className="form-grid">
            <label className="field">
              Academic Calendar
              <select name="calendarId" required>
                {calendars.map((calendar) => (
                  <option key={calendar.id} value={calendar.id}>
                    {calendar.name} ({calendar.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Term Name
              <input maxLength={100} name="name" placeholder="3rd Trimester" required />
            </label>
            <label className="field">
              Sequence
              <input defaultValue={1} max={20} min={1} name="sequence" required type="number" />
            </label>
            <label className="field">
              Availability
              <select defaultValue="true" name="available">
                <option value="true">Available</option>
                <option value="false">Unavailable</option>
              </select>
            </label>
            <button className="primary-button form-submit">Add Academic Term</button>
          </form>
        </details>

        <DataTable
          caption="Academic calendars"
          columns={[
            {
              key: "calendar",
              header: "Calendar",
              render: (calendar) => (
                <div>
                  <strong>{calendar.name}</strong>
                  <p className="muted">{calendar.code}</p>
                </div>
              ),
            },
            {
              key: "current",
              header: "Current Period",
              render: (calendar) =>
                calendar.currentPeriod ? (
                  <span>
                    {calendar.currentPeriod.academicYear.label} — {calendar.currentPeriod.term.name}
                  </span>
                ) : (
                  <span className="muted">Not configured</span>
                ),
            },
            {
              key: "availability",
              header: "Availability",
              render: (calendar) => (
                <span className={`status ${calendar.available ? "active" : "inactive"}`}>
                  {calendar.available ? "AVAILABLE" : "UNAVAILABLE"}
                </span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              render: (calendar) => (
                <form action={availabilityCalendarAction}>
                  <input name="calendarId" type="hidden" value={calendar.id} />
                  <input
                    name="available"
                    type="hidden"
                    value={calendar.available ? "false" : "true"}
                  />
                  <button className="secondary-button">
                    {calendar.available ? "Mark unavailable" : "Mark available"}
                  </button>
                </form>
              ),
            },
          ]}
          emptyMessage="No academic calendars configured."
          label="Academic calendars"
          recordLabel="academic calendar"
          rowKey={(calendar) => calendar.id}
          rows={calendars}
        />

        <DataTable
          caption="Academic term definitions"
          columns={[
            {
              key: "calendar",
              header: "Calendar",
              render: (term) => (
                <span>
                  {term.calendarName} ({term.calendarCode})
                </span>
              ),
            },
            {
              key: "term",
              header: "Term",
              render: (term) => (
                <div>
                  <strong>{term.name}</strong>
                  <p className="muted">Sequence {term.sequence}</p>
                </div>
              ),
            },
            {
              key: "usage",
              header: "Periods / Classes",
              render: (term) => (
                <span className="muted">
                  {term._count.periods} periods · {classUsage(term.periods)} classes
                </span>
              ),
            },
            {
              key: "availability",
              header: "Availability",
              render: (term) => (
                <span className={`status ${term.available ? "active" : "inactive"}`}>
                  {term.available ? "AVAILABLE" : "UNAVAILABLE"}
                </span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              className: "faculty-actions-cell",
              render: (term) => (
                <div className="faculty-actions">
                  <details>
                    <summary className="text-button">Edit</summary>
                    <form action={updateTermAction} className="form-grid">
                      <input name="termId" type="hidden" value={term.id} />
                      <input name="calendarId" type="hidden" value={term.calendarId} />
                      <label className="field">
                        Term Name
                        <input defaultValue={term.name} maxLength={100} name="name" required />
                      </label>
                      <label className="field">
                        Sequence
                        <input
                          defaultValue={term.sequence}
                          max={20}
                          min={1}
                          name="sequence"
                          required
                          type="number"
                        />
                      </label>
                      <label className="field">
                        Availability
                        <select defaultValue={String(term.available)} name="available">
                          <option value="true">Available</option>
                          <option value="false">Unavailable</option>
                        </select>
                      </label>
                      <button className="secondary-button form-submit">Save Term</button>
                    </form>
                  </details>
                  <form action={availabilityTermAction}>
                    <input name="termId" type="hidden" value={term.id} />
                    <input
                      name="available"
                      type="hidden"
                      value={term.available ? "false" : "true"}
                    />
                    <button className="secondary-button">
                      {term.available ? "Mark unavailable" : "Mark available"}
                    </button>
                  </form>
                </div>
              ),
            },
          ]}
          emptyMessage="No academic terms configured."
          label="Academic terms"
          recordLabel="academic term"
          rowKey={(term) => term.id}
          rows={terms}
        />
      </section>
    </AppShell>
  );
}
