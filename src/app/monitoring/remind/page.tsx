import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { previewMonitoringReminders } from "@/modules/monitoring/services/monitoring-reminder-service";
import { renderMonitoringReminderEmail } from "@/modules/notifications/templates/monitoring-reminder-email";

import { sendRemindersAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ReminderReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  const query = await searchParams;
  const raw = query.keys;
  const keys = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter(Boolean);
  if (!keys.length) redirect("/monitoring");
  let preview: Awaited<ReturnType<typeof previewMonitoringReminders>>;
  try {
    preview = await previewMonitoringReminders(actor, keys);
  } catch (error) {
    return (
      <AppShell actor={actor} title="Reminder Review">
        <section className="workspace-page">
          <p className="notice error" role="alert">
            {error instanceof Error ? error.message : "Reminder review is unavailable."}
          </p>
          <Link className="secondary-button" href="/monitoring">
            Back to Monitoring
          </Link>
        </section>
      </AppShell>
    );
  }
  return (
    <AppShell actor={actor} title="Reminder Review">
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Manual Reminders</span>
            <h1>Review Badge Issuance Reminders</h1>
            <p>
              {preview.groups.length} faculty recipient{preview.groups.length === 1 ? "" : "s"} ·{" "}
              {preview.keys.length} outstanding requirement{preview.keys.length === 1 ? "" : "s"}.
              Reminders are grouped per faculty member.
            </p>
          </div>
        </div>
        <form action={sendRemindersAction} className="panel">
          {preview.keys.map((key) => (
            <input key={key} name="keys" type="hidden" value={key} />
          ))}
          {preview.groups.map((group) => {
            const email = renderMonitoringReminderEmail({
              facultyName: group.facultyName,
              requirements: group.requirements,
              link: group.link,
            });
            return (
              <article className="reminder-review-card" key={group.facultyId}>
                <h2>{group.facultyName}</h2>
                <p className="muted">{group.recipientEmail}</p>
                <ul>
                  {group.requirements.map((requirement) => (
                    <li key={`${requirement.classId}-${requirement.badgeName}`}>
                      {requirement.courseCode} · {requirement.courseTitle} · Section{" "}
                      {requirement.section} · {requirement.term} {requirement.academicYear} ·{" "}
                      {requirement.gradingPeriod} · {requirement.badgeName} · issued{" "}
                      {requirement.issued}/{requirement.enrolled}
                    </li>
                  ))}
                </ul>
                <details>
                  <summary className="text-button">Preview email</summary>
                  <p>
                    <strong>{email.subject}</strong>
                  </p>
                  <pre className="reminder-preview">{email.text}</pre>
                </details>
              </article>
            );
          })}
          <div className="dialog-actions">
            <Link className="secondary-button" href="/monitoring">
              Cancel
            </Link>
            <button className="primary-button">Confirm &amp; Send Reminders</button>
          </div>
        </form>
      </section>
    </AppShell>
  );
}
