import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  previewMonitoringReminders,
  queueMonitoringReminders,
} from "./monitoring-reminder-service";

const suffix = randomUUID().slice(0, 8);
const prefix = `s8j4-reminder-auth-${suffix}`;
const term = "First Semester";
const academicYear = "2026-2027";

let administrator: Actor;
let facultyOne: Actor;
let facultyTwo: Actor;
let schoolCoordinator: Actor;
let classCoordinator: Actor;
let courseId = "";
let classOneId = "";
let classTwoId = "";
let prelimBadgeId = "";
let midtermBadgeId = "";
let reminderRoleId = "";

const userIds: string[] = [];
const classIds: string[] = [];
const studentIds: string[] = [];
const badgeDefinitionIds: string[] = [];
const mappingIds: string[] = [];

async function createUser(label: string, role: "ADMIN" | "FACULTY"): Promise<Actor> {
  const id = `${prefix}-${label}`;
  const email = `${id}@example.test`;
  const user = await prisma.user.create({
    data: {
      id,
      name: `Reminder Authorization ${label}`,
      email,
      normalizedEmail: email,
      passwordHash: "not-used-by-integration-test",
      role,
      status: "ACTIVE",
    },
  });
  userIds.push(user.id);
  return { id: user.id, name: user.name, email: user.email, role };
}

async function createClassWithStudent(owner: Actor, section: string, index: number) {
  const classRecord = await prisma.class.create({
    data: {
      ownerUserId: owner.id,
      courseId,
      courseCode: `S8J4-${suffix}`,
      title: "Monitoring Reminder Authorization",
      section,
      term,
      academicYear,
      status: "ACTIVE",
    },
  });
  classIds.push(classRecord.id);

  const studentId = `${prefix}-student-${index}`;
  await prisma.student.create({
    data: {
      id: studentId,
      studentNumber: `S8J4-${suffix}-${index}`,
      firstName: `Student ${index}`,
      lastName: "Reminder Authorization",
      email: `${studentId}@example.test`,
    },
  });
  studentIds.push(studentId);
  await prisma.classStudent.create({
    data: {
      classId: classRecord.id,
      studentId,
      enrollmentStatus: "ACTIVE",
    },
  });
  return classRecord;
}

async function createApprovedBadge(label: string) {
  const definition = await prisma.badgeDefinition.create({
    data: {
      courseId,
      name: `${label} ${suffix}`,
      createdByUserId: facultyOne.id,
      status: "APPROVED",
    },
  });
  badgeDefinitionIds.push(definition.id);
  return definition;
}

function requirementKey(classId: string, badgeDefinitionId: string) {
  return `${classId}|${badgeDefinitionId}`;
}

function requirementKeys(value: unknown) {
  return (value as Array<{ classId: string; badgeDefinitionId: string }>)
    .map((requirement) => requirementKey(requirement.classId, requirement.badgeDefinitionId))
    .sort();
}

beforeAll(async () => {
  administrator = await createUser("administrator", "ADMIN");
  facultyOne = await createUser("faculty-one", "FACULTY");
  facultyTwo = await createUser("faculty-two", "FACULTY");
  schoolCoordinator = await createUser("school-coordinator", "FACULTY");
  classCoordinator = await createUser("class-coordinator", "FACULTY");

  const course = await prisma.course.create({
    data: {
      code: `S8J4-${suffix}`,
      normalizedCode: `s8j4-${suffix}`,
      title: "Monitoring Reminder Authorization",
      description: "Isolated monitoring reminder authorization fixture",
      status: "ACTIVE",
    },
  });
  courseId = course.id;

  const classOne = await createClassWithStudent(facultyOne, "A", 1);
  classOneId = classOne.id;
  const classTwo = await createClassWithStudent(facultyTwo, "B", 2);
  classTwoId = classTwo.id;

  const prelimBadge = await createApprovedBadge("Prelim Required Badge");
  prelimBadgeId = prelimBadge.id;
  const midtermBadge = await createApprovedBadge("Midterm Required Badge");
  midtermBadgeId = midtermBadge.id;

  for (const [gradingPeriod, badgeDefinitionId] of [
    ["Prelim", prelimBadgeId],
    ["Midterm", midtermBadgeId],
  ] as const) {
    const mapping = await prisma.requiredBadgeMapping.create({
      data: {
        courseId,
        term,
        gradingPeriod,
        badgeDefinitionId,
        deadlineAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdByUserId: administrator.id,
      },
    });
    mappingIds.push(mapping.id);
  }

  const programCoordinatorRole = await prisma.facultyRole.findUniqueOrThrow({
    where: { slug: "program-coordinator" },
  });
  const reminderRole = await prisma.facultyRole.create({
    data: {
      id: `${prefix}-role`,
      slug: `monitoring-reminder-${suffix}`,
      name: "Monitoring Reminder Authorization",
      isSystem: false,
      permissions: { create: [{ permission: "monitoring.remind" }] },
    },
  });
  reminderRoleId = reminderRole.id;

  await prisma.facultyRoleAssignment.createMany({
    data: [
      { userId: schoolCoordinator.id, roleId: programCoordinatorRole.id, scope: "SCHOOL" },
      { userId: schoolCoordinator.id, roleId: reminderRole.id, scope: "SCHOOL" },
      {
        userId: classCoordinator.id,
        roleId: programCoordinatorRole.id,
        scope: "CLASS",
        classId: classOneId,
      },
      {
        userId: classCoordinator.id,
        roleId: reminderRole.id,
        scope: "CLASS",
        classId: classOneId,
      },
    ],
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.monitoringReminder.deleteMany({
    where: { createdByUserId: { in: userIds } },
  });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.classStudent.deleteMany({ where: { classId: { in: classIds } } });
  await prisma.requiredBadgeMapping.deleteMany({ where: { id: { in: mappingIds } } });
  await prisma.badgeDefinition.deleteMany({ where: { id: { in: badgeDefinitionIds } } });
  await prisma.class.deleteMany({ where: { id: { in: classIds } } });
  if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
  if (reminderRoleId) {
    await prisma.facultyRolePermission.deleteMany({ where: { roleId: reminderRoleId } });
    await prisma.facultyRole.deleteMany({ where: { id: reminderRoleId } });
  }
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("monitoring reminder authorization (MariaDB)", () => {
  it("groups administrator selections by faculty and queues one correctly attributed reminder per faculty", async () => {
    const classOnePrelimKey = requirementKey(classOneId, prelimBadgeId);
    const classOneMidtermKey = requirementKey(classOneId, midtermBadgeId);
    const classTwoPrelimKey = requirementKey(classTwoId, prelimBadgeId);
    const selectedKeys = [classOnePrelimKey, classOneMidtermKey, classTwoPrelimKey];

    const preview = await previewMonitoringReminders(administrator, selectedKeys);
    expect(preview.groups).toHaveLength(2);
    expect(new Set(preview.keys)).toEqual(new Set(selectedKeys));

    const facultyOneGroup = preview.groups.find((group) => group.facultyId === facultyOne.id)!;
    expect(facultyOneGroup).toMatchObject({
      facultyName: facultyOne.name,
      recipientEmail: facultyOne.email,
    });
    expect(requirementKeys(facultyOneGroup.requirements)).toEqual(
      [classOnePrelimKey, classOneMidtermKey].sort(),
    );

    const facultyTwoGroup = preview.groups.find((group) => group.facultyId === facultyTwo.id)!;
    expect(facultyTwoGroup).toMatchObject({
      facultyName: facultyTwo.name,
      recipientEmail: facultyTwo.email,
    });
    expect(requirementKeys(facultyTwoGroup.requirements)).toEqual([classTwoPrelimKey]);

    const queued = await queueMonitoringReminders(administrator, selectedKeys);
    expect(queued.created).toHaveLength(2);
    expect(queued.created.map((reminder) => reminder.recipientUserId).sort()).toEqual(
      [facultyOne.id, facultyTwo.id].sort(),
    );

    const stored = await prisma.monitoringReminder.findMany({
      where: { createdByUserId: administrator.id },
    });
    expect(stored).toHaveLength(2);
    expect(stored.map((reminder) => reminder.id).sort()).toEqual(
      queued.created.map((reminder) => reminder.id).sort(),
    );

    const facultyOneReminder = stored.find(
      (reminder) => reminder.recipientUserId === facultyOne.id,
    )!;
    expect(facultyOneReminder).toMatchObject({
      createdByUserId: administrator.id,
      recipientEmail: facultyOne.email,
      recipientName: facultyOne.name,
    });
    expect(requirementKeys(facultyOneReminder.requirementsJson)).toEqual(
      [classOnePrelimKey, classOneMidtermKey].sort(),
    );

    const facultyTwoReminder = stored.find(
      (reminder) => reminder.recipientUserId === facultyTwo.id,
    )!;
    expect(facultyTwoReminder).toMatchObject({
      createdByUserId: administrator.id,
      recipientEmail: facultyTwo.email,
      recipientName: facultyTwo.name,
    });
    expect(requirementKeys(facultyTwoReminder.requirementsJson)).toEqual([classTwoPrelimKey]);
  });

  it("allows a school-scoped Program Coordinator with monitoring.remind to preview and queue in-scope reminders", async () => {
    const selectedKey = requirementKey(classTwoId, midtermBadgeId);
    const preview = await previewMonitoringReminders(schoolCoordinator, [selectedKey]);
    expect(preview.groups).toHaveLength(1);
    expect(preview.groups[0]).toMatchObject({
      facultyId: facultyTwo.id,
      facultyName: facultyTwo.name,
      recipientEmail: facultyTwo.email,
    });
    expect(requirementKeys(preview.groups[0]?.requirements)).toEqual([selectedKey]);

    const queued = await queueMonitoringReminders(schoolCoordinator, [selectedKey]);
    expect(queued.created).toHaveLength(1);
    expect(queued.created[0]).toMatchObject({
      createdByUserId: schoolCoordinator.id,
      recipientUserId: facultyTwo.id,
      recipientEmail: facultyTwo.email,
      recipientName: facultyTwo.name,
    });
    expect(requirementKeys(queued.created[0]?.requirementsJson)).toEqual([selectedKey]);
  });

  it("denies a class-scoped Program Coordinator an out-of-scope selected key in preview and queue", async () => {
    const outOfScopeKey = requirementKey(classTwoId, prelimBadgeId);
    const remindersBefore = await prisma.monitoringReminder.count({
      where: { createdByUserId: classCoordinator.id },
    });

    await expect(previewMonitoringReminders(classCoordinator, [outOfScopeKey])).rejects.toThrow(
      "outside your scope",
    );
    await expect(queueMonitoringReminders(classCoordinator, [outOfScopeKey])).rejects.toThrow(
      "outside your scope",
    );

    await expect(
      prisma.monitoringReminder.count({ where: { createdByUserId: classCoordinator.id } }),
    ).resolves.toBe(remindersBefore);
  });

  it("leaves queued reminders pending without sending external email", async () => {
    const selectedKey = requirementKey(classOneId, prelimBadgeId);
    const queued = await queueMonitoringReminders(classCoordinator, [selectedKey]);
    expect(queued.created).toHaveLength(1);

    const reminder = await prisma.monitoringReminder.findUniqueOrThrow({
      where: { id: queued.created[0]!.id },
    });
    expect(reminder).toMatchObject({
      status: "PENDING",
      attemptCount: 0,
      sentAt: null,
      providerStatus: null,
      providerStatusAt: null,
      providerMessageId: null,
      lastErrorCategory: null,
      safeDiagnosticCode: null,
    });
    await expect(
      prisma.notificationDeliveryEvent.count({ where: { monitoringReminderId: reminder.id } }),
    ).resolves.toBe(0);
  });
});
