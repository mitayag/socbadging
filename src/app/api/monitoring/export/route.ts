import ExcelJS from "exceljs";
import { NextResponse } from "next/server";

import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  getMonitoringReport,
  type MonitoringStatus,
} from "@/modules/monitoring/services/monitoring-service";

export const runtime = "nodejs";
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

function safeCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function csv(rows: Array<Array<unknown>>) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = safeCell(cell);
          return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
        })
        .join(","),
    )
    .join("\n");
}

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor || actor.role === "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const status = statuses.includes(params.get("status") as MonitoringStatus)
    ? (params.get("status") as MonitoringStatus)
    : undefined;
  let report;
  try {
    report = await getMonitoringReport(actor, {
      query: params.get("q") ?? undefined,
      academicYear: params.get("academicYear") ?? undefined,
      term: params.get("term") ?? undefined,
      gradingPeriod: params.get("gradingPeriod") ?? undefined,
      departmentId: params.get("departmentId") ?? undefined,
      facultyId: params.get("facultyId") ?? undefined,
      courseId: params.get("courseId") ?? undefined,
      classId: params.get("classId") ?? undefined,
      badgeDefinitionId: params.get("badgeDefinitionId") ?? undefined,
      status,
      mode: params.get("mode") === "never" ? "never" : "requested",
      page: 1,
      pageSize: 5000,
    });
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const format = params.get("format") === "xlsx" ? "xlsx" : "csv";
  const rows = [
    [
      "Faculty",
      "Department",
      "Course",
      "Title",
      "Section",
      "Academic Year",
      "Term",
      "Grading Period",
      "Required Badge",
      "Enrolled",
      "Issued",
      "Not Issued",
      "Coverage %",
      "Eligibility",
      "Status",
    ],
    ...report.rows.map((row) => [
      row.facultyName,
      row.departmentName,
      row.courseCode,
      row.courseTitle,
      row.section,
      row.academicYear,
      row.term,
      row.gradingPeriod,
      row.badgeName,
      row.enrolled,
      row.issued,
      row.notIssued,
      row.coverage,
      row.eligibility,
      row.status,
    ]),
  ];
  const studentRows = report.students.map((student) => [
    student.studentNumber,
    student.studentName,
    student.facultyName,
    student.departmentName,
    student.courseCode,
    student.section,
    student.badgeName,
    student.gradingPeriod,
    student.issuanceStatus,
    student.reason ?? "",
  ]);
  if (studentRows.length) {
    rows.push(
      [],
      ["Students Not Issued"],
      [
        "Student ID",
        "Student Name",
        "Faculty",
        "Department",
        "Course",
        "Section",
        "Badge",
        "Period",
        "Status",
        "Reason",
      ],
      ...studentRows,
    );
  }
  if (format === "csv") {
    return new NextResponse(csv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="stage8-monitoring.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Monitoring");
  for (const row of rows) sheet.addRow(row.map(safeCell));
  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="stage8-monitoring.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
