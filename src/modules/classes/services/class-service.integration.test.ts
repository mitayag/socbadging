import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/platform/db/prisma";
import type { Actor } from "@/modules/identity/types";
import { AuthorizationError } from "@/modules/identity/policies/authorization";

import {
  ClassDeletionBlockedError,
  deleteClass,
  listArchivedClasses,
  listClasses,
  restoreClass,
} from "./class-service";

const prefix = "hf01-integration-";
const now = new Date("2026-12-08T09:00:00.000Z");

type Fixture = {
  faculty: Actor;
  otherFaculty: Actor;
  admin: Actor;
  classId: string;
  badgeTemplateId: string;
  studentId: string;
  studentUserId: string;
  courseId: string;
};

let fixture: Fixture;

function uniqueId(label: string) {
  return `${prefix}${label}-${crypto.randomUUID()}`;
}

async function createFixture(): Promise<Fixture> {
  const facultyId = uniqueId("faculty");
  const otherFacultyId = uniqueId("faculty-other");
  const adminId = uniqueId("admin");
  const classId = uniqueId("class");
  const badgeTemplateId = uniqueId("badge");
  const studentId = uniqueId("student");
  const studentUserId = uniqueId("student-user");
  const courseId = uniqueId("course");

  const facultyEmail = `${facultyId}@example.test`;
  const otherFacultyEmail = `${otherFacultyId}@example.test`;
  const adminEmail = `${adminId}@example.test`;
  const studentEmail = `${studentUserId}@example.test`;

  await prisma.user.createMany({
    data: [
      {
        id: facultyId,
        name: "HF-01 Faculty",
        email: facultyEmail,
        normalizedEmail: facultyEmail,
        passwordHash: "not-used",
        role: "FACULTY",
        status: "ACTIVE",
      },
      {
        id: otherFacultyId,
        name: "HF-01 Other Faculty",
        email: otherFacultyEmail,
        normalizedEmail: otherFacultyEmail,
        passwordHash: "not-used",
        role: "FACULTY",
        status: "ACTIVE",
      },
      {
        id: adminId,
        name: "HF-01 Admin",
        email: adminEmail,
        normalizedEmail: adminEmail,
        passwordHash: "not-used",
        role: "ADMIN",
        status: "ACTIVE",
      },
      {
        id: studentUserId,
        name: "HF-01 Student",
        email: studentEmail,
        normalizedEmail: studentEmail,
        passwordHash: "not-used",
        role: "STUDENT",
        status: "ACTIVE",
      },
    ],
  });

  await prisma.course.create({
    data: {
      id: courseId,
      code: "HF01-101",
      normalizedCode: courseId,
      title: "HF-01 Course",
      status: "ACTIVE",
    },
  });
  await prisma.class.create({
    data: {
      id: classId,
      ownerUserId: facultyId,
      courseId,
      courseCode: "HF01-101",
      title: "HF-01 Class",
      section: "A",
      term: "First Semester",
      academicYear: "2026-2027",
      status: "ACTIVE",
    },
  });
  await prisma.student.create({
    data: {
      id: studentId,
      studentNumber: uniqueId("student-number"),
      firstName: "HF-01",
      lastName: "Student",
      email: `${studentId}@example.test`,
    },
  });
  await prisma.studentAccount.create({
    data: { userId: studentUserId, studentId, activatedAt: now },
  });
  await prisma.classStudent.create({ data: { classId, studentId, enrollmentStatus: "ACTIVE" } });
  await prisma.badgeTemplate.create({
    data: {
      id: badgeTemplateId,
      classId,
      ownerUserId: facultyId,
      name: "HF-01 Badge",
      description: "Integration badge for HF-01 lifecycle tests.",
      criteria: "Complete the HF-01 validation activity.",
      imagePath: "badges/hf01-integration.png",
      status: "ACTIVE",
    },
  });

  return {
    faculty: { id: facultyId, name: "HF-01 Faculty", email: facultyEmail, role: "FACULTY" },
    otherFaculty: {
      id: otherFacultyId,
      name: "HF-01 Other Faculty",
      email: otherFacultyEmail,
      role: "FACULTY",
    },
    admin: { id: adminId, name: "HF-01 Admin", email: adminEmail, role: "ADMIN" },
    classId,
    badgeTemplateId,
    studentId,
    studentUserId,
    courseId,
  };
}

function issuanceData(status: "ACTIVE" | "REVOKED" | "EXPIRED") {
  return {
    publicId: uniqueId("public"),
    classId: fixture.classId,
    badgeTemplateId: fixture.badgeTemplateId,
    studentId: fixture.studentId,
    issuerUserId: fixture.faculty.id,
    status,
    issuedAt: now,
    recipientSnapshotJson: { name: "HF-01 Student" },
    achievementSnapshotJson: { name: "HF-01 Badge" },
    issuerSnapshotJson: { name: "HF-01 Faculty" },
    credentialJson: { id: uniqueId("credential") },
    ...(status === "REVOKED" ? { revokedAt: now, revocationReason: "Integration test" } : {}),
  };
}

async function removeFixture(item: Fixture) {
  await prisma.notificationDelivery.deleteMany({ where: { issuance: { classId: item.classId } } });
  await prisma.credentialStatusAllocation.deleteMany({
    where: { issuance: { classId: item.classId } },
  });
  await prisma.badgeIssuance.deleteMany({ where: { classId: item.classId } });
  await prisma.issuanceTupleReservation.deleteMany({ where: { classId: item.classId } });
  await prisma.issuanceBatch.deleteMany({ where: { classId: item.classId } });
  await prisma.auditLog.deleteMany({
    where: {
      OR: [{ entityId: item.classId }, { actorUserId: { in: [item.faculty.id, item.admin.id] } }],
    },
  });
  await prisma.classStudent.deleteMany({ where: { classId: item.classId } });
  await prisma.badgeTemplate.deleteMany({ where: { classId: item.classId } });
  await prisma.studentAccount.deleteMany({ where: { studentId: item.studentId } });
  await prisma.student.deleteMany({ where: { id: item.studentId } });
  await prisma.class.deleteMany({ where: { id: item.classId } });
  await prisma.course.deleteMany({ where: { id: item.courseId } });
  await prisma.user.deleteMany({
    where: {
      id: { in: [item.faculty.id, item.otherFaculty.id, item.admin.id, item.studentUserId] },
    },
  });
}

beforeEach(async () => {
  fixture = await createFixture();
});

afterEach(async () => {
  if (fixture) await removeFixture(fixture);
});

describe("HF-01 class lifecycle integration", () => {
  it("lists only active, non-deleted classes in My Classes", async () => {
    const active = await listClasses(fixture.faculty, "", 1, { pageSize: 10 });
    expect(active.items.some((item) => item.id === fixture.classId)).toBe(true);

    await prisma.class.update({
      where: { id: fixture.classId },
      data: { status: "ARCHIVED" },
    });
    const afterArchive = await listClasses(fixture.faculty, "", 1, { pageSize: 10 });
    expect(afterArchive.items.some((item) => item.id === fixture.classId)).toBe(false);

    const archived = await listArchivedClasses(fixture.faculty, {}, 1, { pageSize: 10 });
    expect(archived.items.some((item) => item.id === fixture.classId)).toBe(true);
  });

  it.each(["ACTIVE", "REVOKED", "EXPIRED"] as const)(
    "rejects deletion when a %s issuance exists",
    async (status) => {
      await prisma.badgeIssuance.create({ data: issuanceData(status) });
      await expect(deleteClass(fixture.faculty, fixture.classId)).rejects.toBeInstanceOf(
        ClassDeletionBlockedError,
      );
      const stored = await prisma.class.findUniqueOrThrow({ where: { id: fixture.classId } });
      expect(stored.deletedAt).toBeNull();
    },
  );

  it("soft-deletes an eligible class and preserves related records", async () => {
    const enrollmentBefore = await prisma.classStudent.count({
      where: { classId: fixture.classId },
    });
    const accountBefore = await prisma.studentAccount.count({
      where: { studentId: fixture.studentId },
    });
    const courseBefore = await prisma.course.findUniqueOrThrow({
      where: { id: fixture.courseId },
    });
    const badgeBefore = await prisma.badgeTemplate.findUniqueOrThrow({
      where: { id: fixture.badgeTemplateId },
    });

    await deleteClass(fixture.faculty, fixture.classId);

    const stored = await prisma.class.findUniqueOrThrow({ where: { id: fixture.classId } });
    expect(stored.deletedAt).not.toBeNull();
    expect(stored.status).toBe("ARCHIVED");

    expect(await prisma.classStudent.count({ where: { classId: fixture.classId } })).toBe(
      enrollmentBefore,
    );
    expect(await prisma.studentAccount.count({ where: { studentId: fixture.studentId } })).toBe(
      accountBefore,
    );
    expect(await prisma.course.findUniqueOrThrow({ where: { id: fixture.courseId } })).toEqual(
      courseBefore,
    );
    expect(
      await prisma.badgeTemplate.findUniqueOrThrow({ where: { id: fixture.badgeTemplateId } }),
    ).toEqual(badgeBefore);

    const archived = await listArchivedClasses(fixture.faculty, {}, 1, { pageSize: 10 });
    expect(archived.items.some((item) => item.id === fixture.classId)).toBe(false);

    const audit = await prisma.auditLog.findFirst({
      where: { entityId: fixture.classId, action: "class.deleted" },
    });
    expect(audit).not.toBeNull();
  });

  it("restores an archived class to My Classes", async () => {
    await prisma.class.update({
      where: { id: fixture.classId },
      data: { status: "ARCHIVED" },
    });
    await restoreClass(fixture.faculty, fixture.classId);

    const stored = await prisma.class.findUniqueOrThrow({ where: { id: fixture.classId } });
    expect(stored.status).toBe("ACTIVE");
    expect(stored.deletedAt).toBeNull();
    const active = await listClasses(fixture.faculty, "", 1, { pageSize: 10 });
    expect(active.items.some((item) => item.id === fixture.classId)).toBe(true);
  });

  it("rejects unauthorized deletion, archive and restore", async () => {
    await expect(deleteClass(fixture.otherFaculty, fixture.classId)).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    await expect(deleteClass(fixture.admin, fixture.classId)).rejects.toBeInstanceOf(
      AuthorizationError,
    );

    await prisma.class.update({
      where: { id: fixture.classId },
      data: { status: "ARCHIVED" },
    });
    await expect(restoreClass(fixture.otherFaculty, fixture.classId)).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    await expect(restoreClass(fixture.admin, fixture.classId)).rejects.toBeInstanceOf(
      AuthorizationError,
    );
  });

  it("does not let concurrent issuance bypass deletion eligibility", async () => {
    let releaseWriter: () => void = () => undefined;
    const writerGate = new Promise<void>((resolve) => {
      releaseWriter = resolve;
    });
    let writerLocked: () => void = () => undefined;
    const writerLockedGate = new Promise<void>((resolve) => {
      writerLocked = resolve;
    });

    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM classes WHERE id = ${fixture.classId} FOR UPDATE`;
      await tx.badgeIssuance.create({ data: issuanceData("ACTIVE") });
      writerLocked();
      await writerGate;
    });

    await writerLockedGate;
    const deletion = deleteClass(fixture.faculty, fixture.classId);
    await new Promise((resolve) => setTimeout(resolve, 250));
    releaseWriter();

    await writer;
    await expect(deletion).rejects.toBeInstanceOf(ClassDeletionBlockedError);

    const stored = await prisma.class.findUniqueOrThrow({ where: { id: fixture.classId } });
    expect(stored.deletedAt).toBeNull();
    expect(await prisma.badgeIssuance.count({ where: { classId: fixture.classId } })).toBe(1);
  });
});
