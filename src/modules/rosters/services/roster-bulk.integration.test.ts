import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { bulkRemoveEnrollments, bulkResendWelcome, bulkRestoreEnrollments } from "./roster-service";

const suffix = randomUUID().slice(0, 8);
const userIds: string[] = [];
const studentIds: string[] = [];
let courseId = "";
let classId = "";
let faculty: Actor;
let otherFaculty: Actor;

async function user(label: string): Promise<Actor> {
  const id = `v112-${label}-${suffix}`;
  await prisma.user.create({
    data: {
      id,
      name: `v1.1.2 ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  userIds.push(id);
  return { id, name: `v1.1.2 ${label}`, email: `${id}@example.test`, role: "FACULTY" };
}

beforeAll(async () => {
  faculty = await user("faculty");
  otherFaculty = await user("other");
  const course = await prisma.course.create({
    data: {
      code: `V112-${suffix}`,
      normalizedCode: `v112-${suffix}`,
      title: "Bulk Roster Course",
      description: "Bulk roster integration",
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
  for (let index = 0; index < 2; index += 1) {
    const id = `v112-student-${index}-${suffix}`;
    studentIds.push(id);
    await prisma.student.create({
      data: {
        id,
        studentNumber: `V112-${suffix}-${index}`,
        firstName: `Student ${index}`,
        lastName: "Bulk",
        email: `${id}@example.test`,
      },
    });
    await prisma.classStudent.create({
      data: {
        classId,
        studentId: id,
        enrollmentStatus: index === 0 ? "ACTIVE" : "REMOVED",
      },
    });
  }
});

afterAll(async () => {
  await prisma.enrollmentNotification.deleteMany({ where: { classId } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.classStudent.deleteMany({ where: { classId } });
  await prisma.class.deleteMany({ where: { id: classId } });
  await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("v1.1.2 bulk enrollment removal", () => {
  it("removes active enrollments once and preserves the student account", async () => {
    const first = await bulkRemoveEnrollments(faculty, classId, [studentIds[0]!, studentIds[1]!]);
    expect(first).toMatchObject({ removed: 1, skipped: 1, failed: 0 });
    const enrollment = await prisma.classStudent.findUniqueOrThrow({
      where: { classId_studentId: { classId, studentId: studentIds[0]! } },
    });
    expect(enrollment.enrollmentStatus).toBe("REMOVED");
    expect(await prisma.student.findUnique({ where: { id: studentIds[0]! } })).not.toBeNull();
    const removals = await prisma.enrollmentNotification.count({
      where: { classId, studentId: studentIds[0]!, type: "STUDENT_REMOVED" },
    });
    expect(removals).toBe(1);

    const second = await bulkRemoveEnrollments(faculty, classId, [studentIds[0]!]);
    expect(second).toMatchObject({ removed: 0, skipped: 1 });
    expect(
      await prisma.enrollmentNotification.count({
        where: { classId, studentId: studentIds[0]!, type: "STUDENT_REMOVED" },
      }),
    ).toBe(1);
  });

  it("reactivates without creating a duplicate enrollment record", async () => {
    const restored = await bulkRestoreEnrollments(faculty, classId, [studentIds[0]!]);
    expect(restored).toMatchObject({ restored: 1 });
    const enrollments = await prisma.classStudent.count({
      where: { classId, studentId: studentIds[0]! },
    });
    expect(enrollments).toBe(1);
    const again = await bulkRestoreEnrollments(faculty, classId, [studentIds[0]!]);
    expect(again).toMatchObject({ restored: 0, skipped: 1 });
  });

  it("queues a welcome resend with duplicate-request protection", async () => {
    await prisma.enrollmentNotification.deleteMany({
      where: { classId, studentId: studentIds[0]!, type: "STUDENT_WELCOME" },
    });
    const resent = await bulkResendWelcome(faculty, classId, [studentIds[0]!]);
    expect(resent).toMatchObject({ resent: 1 });
    const duplicate = await bulkResendWelcome(faculty, classId, [studentIds[0]!]);
    expect(duplicate).toMatchObject({ resent: 0, skipped: 1 });
  });

  it("denies unauthorized classes and manipulation of unknown students", async () => {
    await expect(bulkRemoveEnrollments(otherFaculty, classId, [studentIds[0]!])).rejects.toThrow(
      /Class owner|permission/i,
    );
    const manipulated = await bulkRemoveEnrollments(faculty, classId, ["not-enrolled-student"]);
    expect(manipulated).toMatchObject({ removed: 0, skipped: 1, failed: 0 });
  });
});
