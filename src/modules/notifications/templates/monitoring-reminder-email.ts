import { emailShell, escapeHtml, formatDate, safePublicUrl } from "./template-utils";
import type { RenderedEmail } from "./template-utils";

export type ReminderRequirement = {
  classId: string;
  badgeDefinitionId: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  term: string;
  academicYear: string;
  gradingPeriod: string;
  badgeName: string;
  deadlineAt: string | null;
  enrolled: number;
  issued: number;
  notIssued: number;
  status: string;
};

export function renderMonitoringReminderEmail(input: {
  facultyName: string;
  requirements: ReminderRequirement[];
  link: string;
  supportContact?: string;
}): RenderedEmail {
  const link = safePublicUrl(input.link);
  if (!link) throw new Error("Reminder link must be an HTTP or HTTPS URL");
  const supportHtml = input.supportContact
    ? `<p>Support: ${escapeHtml(input.supportContact)}</p>`
    : "";
  const items = input.requirements
    .map(
      (item) =>
        `• ${item.courseCode} ${item.courseTitle} — Section ${item.section} (${item.term}, ${item.academicYear})\n  ${item.gradingPeriod} · ${item.badgeName}\n  Issued ${item.issued} of ${item.enrolled}; not issued ${item.notIssued}; status ${item.status.replaceAll("_", " ").toLowerCase()}${item.deadlineAt ? `; deadline ${formatDate(new Date(item.deadlineAt))}` : ""}`,
    )
    .join("\n\n");
  const htmlItems = input.requirements
    .map(
      (item) =>
        `<li><strong>${escapeHtml(item.courseCode)} ${escapeHtml(item.courseTitle)}</strong> — Section ${escapeHtml(
          item.section,
        )} (${escapeHtml(item.term)}, ${escapeHtml(item.academicYear)})<br />${escapeHtml(
          item.gradingPeriod,
        )} · ${escapeHtml(item.badgeName)}<br />Issued ${item.issued} of ${item.enrolled}; not issued ${
          item.notIssued
        }; status ${escapeHtml(item.status.replaceAll("_", " ").toLowerCase())}${
          item.deadlineAt ? `; deadline ${escapeHtml(formatDate(new Date(item.deadlineAt)))}` : ""
        }</li>`,
    )
    .join("");
  return {
    subject: `Badge Issuance Reminder – ${input.requirements.map((item) => `${item.courseCode}/${item.section}`).join(", ")}`,
    text: `Dear ${input.facultyName},\n\nThis is a reminder regarding outstanding digital badge issuance requirements for your assigned class.\n\n${items}\n\nKindly review the badge issuance requirements in the HAU SOC Digital Skills Badging System and complete the necessary actions, or provide the appropriate explanation where applicable.\n\nOpen monitoring: ${link}${input.supportContact ? `\n\nSupport: ${input.supportContact}` : ""}\n\nThank you for your cooperation.\n\nSchool of Computing\nHoly Angel University`,
    html: emailShell(
      `<h1 style="font-size:24px">Badge Issuance Reminder</h1><p>Dear ${escapeHtml(
        input.facultyName,
      )},</p><p>This is a reminder regarding outstanding digital badge issuance requirements for your assigned class.</p><ul>${htmlItems}</ul><p>Kindly review the badge issuance requirements in the HAU SOC Digital Skills Badging System and complete the necessary actions, or provide the appropriate explanation where applicable.</p><p><a href="${escapeHtml(
        link,
      )}">Open Badge Issuance Monitoring</a></p>${supportHtml}<p>Thank you for your cooperation.</p><p>School of Computing<br />Holy Angel University</p>`,
    ),
  };
}
