import { randomUUID } from "node:crypto";

import { hash, verify } from "argon2";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Actor } from "@/modules/identity/types";
import { issueDirectBadge } from "@/modules/issuance/services/direct-issuance-service";
import { listDirectIssueOptions } from "@/modules/issuance/services/issuance-query-service";
import { getMonitoringReport } from "@/modules/monitoring/services/monitoring-service";
import { prisma } from "@/platform/db/prisma";

import { commitImportPreview, createImportPreview } from "./import-service";
import {
  addStudent,
  bulkRemoveEnrollments,
  listRoster,
  resolveRosterStudentIds,
  setEnrollmentStatus,
} from "./roster-service";

const suffix = randomUUID().slice(0, 8);
const userIds: string[] = [];
const studentIds: string[] = [];
const extraStudentIds: string[] = [];
const studentUserIds: string[] = [];
let courseId = "";
let classId = "";
let secondClassId = "";
let badgeTemplateId = "";
let faculty: Actor;
let otherFaculty: Actor;
const password = "Existing-Student-Password!2026";

async function facultyUser(label: string): Promise<Actor> {
  const id = `v118-${label}-${suffix}`;
  await prisma.user.create({
    data: {
      id,
      name: `v1.1.8 ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  userIds.push(id);
  return { id, name: `v1.1.8 ${label}`, email: `${id}@example.test`, role: "FACULTY" };
}

async function studentAccount(studentId: string, status: "ACTIVE" | "SUSPENDED" = "ACTIVE") {
  const userId = `v118-student-user-${studentId}-${suffix}`;
  await prisma.user.create({
    data: {
      id: userId,
      name: `Student ${studentId}`,
      email: `user-${studentId}@example.test`,
      normalizedEmail: `user-${studentId}@example.test`,
      passwordHash: await hash(password, { type: 2 }),
      role: "STUDENT",
      status,
    },
  });
  studentUserIds.push(userId);
  const account = await prisma.studentAccount.create({
    data: { studentId, userId, loginStatus: "PREVIOUSLY_LOGGED_IN" },
  });
  return { userId, accountId: account.id };
}

beforeAll(async () => {
  faculty = await facultyUser("faculty");
  otherFaculty = await facultyUser("other");
  const course = await prisma.course.create({
    data: {
      code: `V118-${suffix}`,
      normalizedCode: `v118-${suffix}`,
      title: "Active Roster Course",
      description: "v1.1.8 roster integration",
    },
  });
  courseId = course.id;
  const classRecord = await prisma.class.create({
    data: {
      ownerUserId: faculty.id,
      courseId,
      courseCode: course.code,
      title: course.title,
      section: "A",
      term: "First Semester",
      academicYear: "2026-2027",
      status: "ACTIVE",
    },
  });
  classId = classRecord.id;
  const secondClass = await prisma.class.create({
    data: {
      ownerUserId: faculty.id,
      courseId,
      courseCode: `${course.code}-OTHER`,
      title: "Second Class",
      section: "B",
      term: "First Semester",
      academicYear: "2026-2027",
      status: "ACTIVE",
    },
  });
  secondClassId = secondClass.id;
  await prisma.classStudent
    .create({
      data: {
        classId: secondClassId,
        studentId: "pending-placeholder",
        enrollmentStatus: "ACTIVE",
      },
    })
    .catch(() => undefined);
  for (let index = 0; index < 10; index += 1) {
    const id = `v118-student-${index}-${suffix}`;
    studentIds.push(id);
    await prisma.student.create({
      data: {
        id,
        studentNumber: `V118-${suffix}-${index}`,
        firstName: `Student ${index}`,
        lastName: "Roster",
        email: `${id}@example.test`,
      },
    });
    await prisma.classStudent.create({
      data: {
        classId,
        studentId: id,
        enrollmentStatus: index < 7 ? "ACTIVE" : "REMOVED",
      },
    });
  }
  await prisma.classStudent.create({
    data: { classId: secondClassId, studentId: studentIds[0]!, enrollmentStatus: "ACTIVE" },
  });
  await studentAccount(studentIds[0]!);
  await studentAccount(studentIds[7]!);
  const template = await prisma.badgeTemplate.create({
    data: {
      classId,
      ownerUserId: faculty.id,
      name: `v1.1.8 Test Badge ${suffix}`,
      description: "Roster eligibility test",
      criteria: "Test criteria",
      imagePath: "badges/test.png",
      status: "ACTIVE",
    },
  });
  badgeTemplateId = template.id;
});

beforeEach(async () => {
  await prisma.enrollmentNotification.deleteMany({ where: { classId } });
  if (extraStudentIds.length) {
    await prisma.classStudent.deleteMany({
      where: { classId, studentId: { in: extraStudentIds } },
    });
  }
  for (let index = 0; index < studentIds.length; index += 1) {
    await prisma.classStudent.update({
      where: { classId_studentId: { classId, studentId: studentIds[index]! } },
      data: { enrollmentStatus: index < 7 ? "ACTIVE" : "REMOVED" },
    });
  }
});

afterAll(async () => {
  await prisma.badgeIssuance.deleteMany({ where: { classId } });
  await prisma.badgeTemplate.deleteMany({ where: { id: badgeTemplateId } });
  await prisma.enrollmentNotification.deleteMany({ where: { classId } });
  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: { in: userIds } },
        { entityId: { in: [...studentIds, ...extraStudentIds, classId, ...userIds] } },
      ],
    },
  });
  await prisma.classStudent.deleteMany({ where: { classId: { in: [classId, secondClassId] } } });
  await prisma.studentAccount.deleteMany({
    where: { studentId: { in: [...studentIds, ...extraStudentIds] } },
  });
  await prisma.student.deleteMany({ where: { id: { in: [...studentIds, ...extraStudentIds] } } });
  await prisma.class.deleteMany({ where: { id: { in: [classId, secondClassId] } } });
  await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.user.deleteMany({ where: { id: { in: [...userIds, ...studentUserIds] } } });
});

describe("v1.1.8 active roster and re-enrollment", () => {
  it("returns only active enrollments for roster counts, search, pagination and selection", async () => {
    const page = await listRoster(faculty, classId, "", undefined, 1, { pageSize: 5 });
    expect(page.total).toBe(7);
    expect(page.pageCount).toBe(2);
    expect(page.items.every((row) => row.enrollmentStatus === "ACTIVE")).toBe(true);

    const removedSearch = await listRoster(faculty, classId, "Student 8", undefined, 1);
    expect(removedSearch.total).toBe(0);
    expect(removedSearch.items).toHaveLength(0);

    const allIds = await resolveRosterStudentIds(faculty, classId, { scope: "all" });
    expect(allIds).toHaveLength(7);
    expect(allIds).not.toContain(studentIds[7]);

    const filteredSelection = await resolveRosterStudentIds(faculty, classId, {
      studentIds: [studentIds[0]!, studentIds[7]!],
    });
    expect(filteredSelection).toEqual([studentIds[0]]);
  });

  it("hides an individually removed student and re-enrolls through the normal add workflow", async () => {
    const accountBefore = await prisma.studentAccount.findUniqueOrThrow({
      where: { studentId: studentIds[0]! },
      include: { user: true },
    });
    await setEnrollmentStatus(faculty, classId, studentIds[0]!, "REMOVED");
    expect((await listRoster(faculty, classId, "", undefined, 1)).total).toBe(6);
    expect(
      await prisma.auditLog.count({
        where: { action: "roster.student_removed", entityId: studentIds[0]! },
      }),
    ).toBeGreaterThan(0);
    expect(
      await prisma.enrollmentNotification.count({
        where: { classId, studentId: studentIds[0]!, type: "STUDENT_REMOVED" },
      }),
    ).toBe(1);
    expect(
      await prisma.classStudent.findUniqueOrThrow({
        where: { classId_studentId: { classId: secondClassId, studentId: studentIds[0]! } },
      }),
    ).toMatchObject({ enrollmentStatus: "ACTIVE" });

    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentIds[0]! } });
    await addStudent(faculty, classId, {
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
    });
    const roster = await listRoster(faculty, classId, "", undefined, 1);
    expect(roster.total).toBe(7);
    expect(roster.items.some((row) => row.student.id === studentIds[0])).toBe(true);
    expect(await prisma.classStudent.count({ where: { classId, studentId: studentIds[0]! } })).toBe(
      1,
    );
    expect(await prisma.student.findUnique({ where: { id: studentIds[0]! } })).not.toBeNull();
    const accountAfter = await prisma.studentAccount.findUniqueOrThrow({
      where: { studentId: studentIds[0]! },
      include: { user: true },
    });
    expect(accountAfter.id).toBe(accountBefore.id);
    expect(accountAfter.user.id).toBe(accountBefore.user.id);
    expect(accountAfter.user.passwordHash).toBe(accountBefore.user.passwordHash);
    await expect(verify(accountAfter.user.passwordHash, password)).resolves.toBe(true);
    expect(
      await prisma.auditLog.count({
        where: { action: "roster.student_restored", entityId: studentIds[0]! },
      }),
    ).toBe(1);
    expect(
      await prisma.enrollmentNotification.count({
        where: { classId, studentId: studentIds[0]!, type: "STUDENT_WELCOME" },
      }),
    ).toBeGreaterThan(0);
  });

  it("does not duplicate an active enrollment and rejects unauthorized re-enrollment", async () => {
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentIds[0]! } });
    await addStudent(faculty, classId, {
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
    });
    expect(await prisma.classStudent.count({ where: { classId, studentId: studentIds[0]! } })).toBe(
      1,
    );
    await expect(
      addStudent(otherFaculty, classId, {
        studentNumber: student.studentNumber,
        firstName: student.firstName,
        lastName: student.lastName,
        email: student.email,
      }),
    ).rejects.toThrow(/Class owner|permission/i);
  });

  it("serializes concurrent re-enrollment without duplicate active rows", async () => {
    await setEnrollmentStatus(faculty, classId, studentIds[0]!, "REMOVED");
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentIds[0]! } });
    const raw = {
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
    };
    await Promise.all([addStudent(faculty, classId, raw), addStudent(faculty, classId, raw)]);
    expect(await prisma.classStudent.count({ where: { classId, studentId: studentIds[0]! } })).toBe(
      1,
    );
    expect(
      await prisma.classStudent.findUniqueOrThrow({
        where: { classId_studentId: { classId, studentId: studentIds[0]! } },
      }),
    ).toMatchObject({ enrollmentStatus: "ACTIVE" });
  });

  it("classifies import rows and restores a removed student through preview/commit", async () => {
    const existingNewId = `v118-existing-new-${suffix}`;
    extraStudentIds.push(existingNewId);
    await prisma.student.create({
      data: {
        id: existingNewId,
        studentNumber: `V118-${suffix}-EXISTING`,
        firstName: "Existing",
        lastName: "New",
        email: `${existingNewId}@example.test`,
      },
    });
    const newNumber = `V118-${suffix}-NEW`;
    const rows = [
      [`V118-${suffix}-7`, "Student 7", "Roster", `${studentIds[7]!}@example.test`],
      [`V118-${suffix}-EXISTING`, "Existing", "New", `${existingNewId}@example.test`],
      [newNumber, "Brand", "New", `new-${suffix}@example.test`],
      [`V118-${suffix}-0`, "Student 0", "Roster", `${studentIds[0]!}@example.test`],
    ];
    const preview = await createImportPreview(faculty, classId, "roster.csv", rows as string[][], {
      studentNumber: 0,
      firstName: 1,
      lastName: 2,
      email: 3,
    });
    expect(preview.validCount).toBe(3);
    expect(preview.errorCount).toBe(1);
    expect(preview.rows.map((row) => row.classification)).toEqual([
      "RE_ENROLL",
      "EXISTING",
      "NEW",
      "ALREADY_ACTIVE",
    ]);
    await expect(commitImportPreview(faculty, preview.id)).rejects.toThrow(
      "Resolve all validation errors before commit",
    );

    const clean = await createImportPreview(
      faculty,
      classId,
      "roster.csv",
      [rows[0]!, rows[2]!] as string[][],
      { studentNumber: 0, firstName: 1, lastName: 2, email: 3 },
    );
    await commitImportPreview(faculty, clean.id);
    expect(
      await prisma.classStudent.findUniqueOrThrow({
        where: { classId_studentId: { classId, studentId: studentIds[7]! } },
      }),
    ).toMatchObject({ enrollmentStatus: "ACTIVE" });
    expect(await prisma.classStudent.count({ where: { classId, studentId: studentIds[7]! } })).toBe(
      1,
    );
    const created = await prisma.student.findFirstOrThrow({ where: { studentNumber: newNumber } });
    extraStudentIds.push(created.id);
    expect((await listRoster(faculty, classId, "", undefined, 1)).total).toBe(9);
  });

  it("excludes removed students from issuance options and keeps existing credentials unchanged", async () => {
    await prisma.badgeIssuance.create({
      data: {
        publicId: `v118-public-${suffix}`,
        classId,
        badgeTemplateId,
        studentId: studentIds[1]!,
        issuerUserId: faculty.id,
        issuedAt: new Date(),
        recipientSnapshotJson: { id: studentIds[1] },
        achievementSnapshotJson: { name: "Test" },
        issuerSnapshotJson: { name: "HAU SOC" },
        credentialJson: { id: `v118-public-${suffix}` },
        signedCredentialJson: { proof: { proofValue: "unchanged-signature" } },
      },
    });
    const before = await prisma.badgeIssuance.findFirstOrThrow({ where: { classId } });
    await setEnrollmentStatus(faculty, classId, studentIds[1]!, "REMOVED");
    const options = await listDirectIssueOptions(faculty, classId);
    expect(options.students.some((student) => student.id === studentIds[1])).toBe(false);
    const attempt = await issueDirectBadge(faculty, {
      classId,
      badgeTemplateId,
      studentIds: [studentIds[1]!],
    });
    expect(attempt.skipped).toBe(1);
    expect(attempt.items[0]?.message).toMatch(/not active/i);
    const after = await prisma.badgeIssuance.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.signedCredentialJson).toEqual(before.signedCredentialJson);
    expect(after.credentialJson).toEqual(before.credentialJson);

    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentIds[1]! } });
    await addStudent(faculty, classId, {
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
    });
    const restored = await listDirectIssueOptions(faculty, classId);
    expect(restored.students.some((item) => item.id === studentIds[1])).toBe(true);
  });

  it("excludes removed students from monitoring and restores them after re-enrollment", async () => {
    const before = await getMonitoringReport(faculty, { classId });
    expect(before.dashboard.activeEnrolledStudents).toBe(7);
    await bulkRemoveEnrollments(faculty, classId, [studentIds[2]!]);
    expect((await listRoster(faculty, classId, "", undefined, 1)).total).toBe(6);
    const removed = await getMonitoringReport(faculty, { classId });
    expect(removed.dashboard.activeEnrolledStudents).toBe(6);
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentIds[2]! } });
    await addStudent(faculty, classId, {
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
    });
    const restored = await getMonitoringReport(faculty, { classId });
    expect(restored.dashboard.activeEnrolledStudents).toBe(7);
  });

  it("does not automatically enable a disabled Student Portal account on re-enrollment", async () => {
    const account = await prisma.studentAccount.findUniqueOrThrow({
      where: { studentId: studentIds[0]! },
    });
    await prisma.user.update({ where: { id: account.userId }, data: { status: "SUSPENDED" } });
    await setEnrollmentStatus(faculty, classId, studentIds[0]!, "REMOVED");
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentIds[0]! } });
    await addStudent(faculty, classId, {
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
    });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: account.userId } })).toMatchObject({
      status: "SUSPENDED",
    });
  });

  it("rejects unauthorized removal", async () => {
    await expect(
      setEnrollmentStatus(otherFaculty, classId, studentIds[0]!, "REMOVED"),
    ).rejects.toThrow(/Class owner|permission/i);
  });
});
