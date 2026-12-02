import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  createDepartmentWithDetails,
  deleteDepartment,
  getDepartmentDependencies,
  listDepartmentsPaginated,
  setDepartmentStatusManaged,
  updateDepartmentDetails,
} from "./department-management-service";

const suffix = randomUUID().slice(0, 8);

let admin: Actor;
let faculty: Actor;
let departmentId = "";
let facultyUserId = "";

beforeAll(async () => {
  const adminUser = await prisma.user.create({
    data: {
      id: `s8-admin-${suffix}`,
      name: "Stage 8 Admin",
      email: `s8-admin-${suffix}@example.test`,
      normalizedEmail: `s8-admin-${suffix}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role: "ADMIN",
      status: "ACTIVE",
    },
  });
  const facultyUser = await prisma.user.create({
    data: {
      id: `s8-faculty-${suffix}`,
      name: "Stage 8 Faculty",
      email: `s8-faculty-${suffix}@example.test`,
      normalizedEmail: `s8-faculty-${suffix}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  facultyUserId = facultyUser.id;
  admin = {
    id: adminUser.id,
    name: adminUser.name,
    email: adminUser.email,
    role: "ADMIN",
  };
  faculty = {
    id: facultyUser.id,
    name: facultyUser.name,
    email: facultyUser.email,
    role: "FACULTY",
  };
});

afterAll(async () => {
  await prisma.facultyProfile.deleteMany({ where: { userId: facultyUserId } });
  if (departmentId) await prisma.department.deleteMany({ where: { id: departmentId } });
  await prisma.auditLog.deleteMany({
    where: { actorUserId: { in: [admin?.id, faculty?.id].filter(Boolean) as string[] } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: [admin?.id, faculty?.id].filter(Boolean) as string[] } },
  });
});

describe("Stage 8 department management (MariaDB)", () => {
  it("creates, lists, updates and archives a department while preserving faculty relationships", async () => {
    const created = await createDepartmentWithDetails(admin, {
      name: `Stage 8 Integration Department ${suffix}`,
      code: `S8-${suffix}`,
      description: "Integration department",
    });
    departmentId = created.id;
    expect(created.normalizedName).toContain("stage 8 integration department");

    await prisma.facultyProfile.create({
      data: {
        userId: facultyUserId,
        employeeId: `S8-EMP-${suffix}`,
        departmentId: created.id,
      },
    });

    const listed = await listDepartmentsPaginated(admin, {
      query: `S8-${suffix}`,
      status: "ACTIVE",
    });
    expect(listed.items.some((item) => item.id === created.id)).toBe(true);
    expect(listed.items.find((item) => item.id === created.id)?._count.facultyProfiles).toBe(1);

    const renamed = await updateDepartmentDetails(admin, created.id, {
      name: `Stage 8 Integration Department Renamed ${suffix}`,
      code: `S8R-${suffix}`,
      description: "Renamed integration department",
      headUserId: facultyUserId,
    });
    expect(renamed.name).toContain("Renamed");
    const profile = await prisma.facultyProfile.findUniqueOrThrow({
      where: { userId: facultyUserId },
      include: { department: true },
    });
    expect(profile.departmentId).toBe(created.id);
    expect(profile.department?.name).toContain("Renamed");

    const dependencies = await getDepartmentDependencies(admin, created.id);
    expect(dependencies.faculty).toBe(1);
    expect(dependencies.head?.id).toBe(facultyUserId);

    await setDepartmentStatusManaged(admin, created.id, "ARCHIVED");
    const archived = await prisma.department.findUniqueOrThrow({ where: { id: created.id } });
    expect(archived.status).toBe("ARCHIVED");
    await setDepartmentStatusManaged(admin, created.id, "ACTIVE");
  });

  it("blocks deletion while faculty are assigned and allows it after reassignment", async () => {
    await expect(deleteDepartment(admin, departmentId)).rejects.toThrow("cannot be deleted");

    await prisma.facultyProfile.update({
      where: { userId: facultyUserId },
      data: { departmentId: null },
    });
    await deleteDepartment(admin, departmentId);
    const missing = await prisma.department.findUnique({ where: { id: departmentId } });
    expect(missing).toBeNull();
    departmentId = "";
  });
});
