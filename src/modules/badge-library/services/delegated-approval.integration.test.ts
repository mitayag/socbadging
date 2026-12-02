import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { reviewBadgeDefinition } from "./badge-library-service";

const suffix = randomUUID().slice(0, 8);
let creator: Actor;
let approver: Actor;
let outsider: Actor;
let departmentId = "";
let otherDepartmentId = "";
let courseId = "";
let definitionId = "";
let versionId = "";
const userIds: string[] = [];
const roleIds: string[] = [];

async function user(label: string) {
  const id = `s8c-${label}-${suffix}`;
  const created = await prisma.user.create({
    data: {
      id,
      name: `Stage 8C ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  userIds.push(created.id);
  return {
    id: created.id,
    name: created.name,
    email: created.email,
    role: "FACULTY" as const,
  };
}

async function role(slug: string, permissions: string[]) {
  const created = await prisma.facultyRole.create({
    data: {
      id: `s8c-role-${slug}-${suffix}`,
      slug: `${slug}-${suffix}`,
      name: slug,
      isSystem: false,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
  roleIds.push(created.id);
  return created;
}

async function assign(
  userId: string,
  roleId: string,
  scope: "SCHOOL" | "DEPARTMENT",
  departmentId: string | null,
) {
  return prisma.facultyRoleAssignment.create({
    data: { userId, roleId, scope, departmentId },
  });
}

beforeAll(async () => {
  creator = await user("creator");
  approver = await user("approver");
  outsider = await user("outsider");

  const department = await prisma.department.create({
    data: {
      name: `Stage 8C Department ${suffix}`,
      normalizedName: `stage 8c department ${suffix}`,
    },
  });
  departmentId = department.id;
  const other = await prisma.department.create({
    data: {
      name: `Stage 8C Other ${suffix}`,
      normalizedName: `stage 8c other ${suffix}`,
    },
  });
  otherDepartmentId = other.id;
  await prisma.facultyProfile.createMany({
    data: [
      { userId: creator.id, departmentId },
      { userId: approver.id, departmentId },
      { userId: outsider.id, departmentId: otherDepartmentId },
    ],
  });

  const course = await prisma.course.create({
    data: {
      code: `S8C-${suffix}`,
      normalizedCode: `S8C-${suffix}`,
      title: "Stage 8C Course",
      status: "ACTIVE",
    },
  });
  courseId = course.id;

  const definition = await prisma.badgeDefinition.create({
    data: {
      courseId,
      name: `Stage 8C Badge ${suffix}`,
      createdByUserId: creator.id,
      status: "PENDING_APPROVAL",
    },
  });
  definitionId = definition.id;
  const version = await prisma.badgeDefinitionVersion.create({
    data: {
      badgeDefinitionId: definition.id,
      version: 1,
      name: `Stage 8C Badge ${suffix}`,
      description: "Integration badge for delegated approval",
      competencies: "Authorization",
      assessmentCriteria: "Demonstrate delegated approval",
      issuingInstitution: "Holy Angel University — School of Computing",
      imagePath: "badges/s8c.png",
      criteria: "Demonstrate delegated approval",
      status: "PENDING_APPROVAL",
      createdByUserId: creator.id,
    },
  });
  versionId = version.id;

  const badgeApproverRole = await role("badge-approver", [
    "badge.proposal.review",
    "badge.proposal.approve",
    "badge.proposal.reject",
  ]);
  await assign(approver.id, badgeApproverRole.id, "DEPARTMENT", departmentId);
  const outsiderRole = await role("outsider-approver", [
    "badge.proposal.review",
    "badge.proposal.approve",
  ]);
  await assign(outsider.id, outsiderRole.id, "DEPARTMENT", otherDepartmentId);
  const creatorRole = await role("creator-approver", ["badge.proposal.approve"]);
  await assign(creator.id, creatorRole.id, "SCHOOL", null);
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.badgeDefinitionReview.deleteMany({
    where: { badgeDefinitionVersion: { badgeDefinitionId: definitionId } },
  });
  await prisma.badgeDefinitionVersion.deleteMany({ where: { badgeDefinitionId: definitionId } });
  await prisma.badgeDefinition.deleteMany({ where: { id: definitionId } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRolePermission.deleteMany({ where: { roleId: { in: roleIds } } });
  await prisma.facultyRole.deleteMany({ where: { id: { in: roleIds } } });
  await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.department.deleteMany({
    where: { id: { in: [departmentId, otherDepartmentId].filter(Boolean) } },
  });
});

describe("delegated badge approval (MariaDB)", () => {
  it("allows an in-department delegated faculty to approve a proposal", async () => {
    const approved = await reviewBadgeDefinition(
      approver,
      versionId,
      "APPROVED",
      "Delegated approval",
    );
    expect(approved.status).toBe("APPROVED");
    const definition = await prisma.badgeDefinition.findUniqueOrThrow({
      where: { id: definitionId },
    });
    expect(definition.status).toBe("APPROVED");
  });

  it("denies an out-of-scope delegated approver", async () => {
    const second = await prisma.badgeDefinitionVersion.create({
      data: {
        badgeDefinitionId: definitionId,
        version: 2,
        name: "Stage 8C Second Version",
        description: "Out of scope test",
        competencies: "Authorization",
        assessmentCriteria: "Out of scope",
        issuingInstitution: "Holy Angel University — School of Computing",
        imagePath: "badges/s8c.png",
        criteria: "Out of scope",
        status: "PENDING_APPROVAL",
        createdByUserId: creator.id,
      },
    });
    await expect(reviewBadgeDefinition(outsider, second.id, "APPROVED")).rejects.toBeTruthy();
  });

  it("blocks self-approval even with an approval permission", async () => {
    const third = await prisma.badgeDefinitionVersion.create({
      data: {
        badgeDefinitionId: definitionId,
        version: 3,
        name: "Stage 8C Self Approval",
        description: "Self approval test",
        competencies: "Authorization",
        assessmentCriteria: "Self approval",
        issuingInstitution: "Holy Angel University — School of Computing",
        imagePath: "badges/s8c.png",
        criteria: "Self approval",
        status: "PENDING_APPROVAL",
        createdByUserId: creator.id,
      },
    });
    await expect(reviewBadgeDefinition(creator, third.id, "APPROVED")).rejects.toThrow(
      "own badge proposal",
    );
  });
});
