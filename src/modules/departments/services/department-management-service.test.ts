import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthorizationError } from "@/modules/identity/policies/authorization";

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(),
  findDepartment: vi.fn(),
  count: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  audit: vi.fn(),
}));

const tx = {
  department: { create: mocks.create, update: mocks.update, delete: mocks.remove },
  auditLog: { create: mocks.audit },
};

vi.mock("@/platform/db/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    facultyProfile: { count: mocks.count },
    facultyRoleAssignment: { count: mocks.count },
    facultyPermissionGrant: { count: mocks.count },
    department: {
      findUniqueOrThrow: mocks.findDepartment,
      count: mocks.count,
      findMany: mocks.findMany,
      update: mocks.update,
      delete: mocks.remove,
    },
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  },
}));

import {
  createDepartmentWithDetails,
  deleteDepartment,
  listDepartmentsPaginated,
} from "./department-management-service";

const admin = {
  id: "admin-1",
  name: "Admin",
  email: "admin@example.edu",
  role: "ADMIN" as const,
};
const faculty = {
  id: "faculty-1",
  name: "Faculty",
  email: "faculty@example.edu",
  role: "FACULTY" as const,
};

describe("department management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUser.mockResolvedValue({ id: "head-1", role: "FACULTY", status: "ACTIVE" });
    mocks.create.mockResolvedValue({ id: "dept-1", name: "School of Computing", code: "SOC" });
    mocks.update.mockResolvedValue({ id: "dept-1" });
    mocks.remove.mockResolvedValue({ id: "dept-1" });
    mocks.count.mockResolvedValue(0);
    mocks.findMany.mockResolvedValue([]);
  });

  it("blocks non-administrators from managing departments", async () => {
    await expect(
      createDepartmentWithDetails(faculty, { name: "School of Computing" }),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(deleteDepartment(faculty, "dept-1")).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("creates a department with normalized code, head and audit", async () => {
    await createDepartmentWithDetails(admin, {
      name: "School of Computing",
      code: " soc ",
      description: "Computing department",
      headUserId: "head-1",
    });
    expect(mocks.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "School of Computing",
        normalizedName: "school of computing",
        code: "SOC",
        description: "Computing department",
        headUserId: "head-1",
      }),
    });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "department.created" }),
    });
  });

  it("rejects an inactive or non-faculty department head", async () => {
    mocks.findUser.mockResolvedValue({ id: "head-1", role: "STUDENT", status: "ACTIVE" });
    await expect(
      createDepartmentWithDetails(admin, { name: "School of Computing", headUserId: "head-1" }),
    ).rejects.toThrow("active faculty or administrator");
  });

  it("refuses to delete a department with assigned faculty", async () => {
    mocks.count.mockResolvedValue(3);
    await expect(deleteDepartment(admin, "dept-1")).rejects.toThrow("cannot be deleted");
  });

  it("deletes an unreferenced department and audits it", async () => {
    mocks.count.mockResolvedValue(0);
    await deleteDepartment(admin, "dept-1");
    expect(mocks.remove).toHaveBeenCalledWith({ where: { id: "dept-1" } });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "department.deleted" }),
    });
  });

  it("paginates departments for administrators", async () => {
    mocks.count.mockResolvedValue(30);
    mocks.findMany.mockResolvedValue([{ id: "dept-1" }]);
    const result = await listDepartmentsPaginated(admin, {
      page: 2,
      pageSize: 10,
      status: "ACTIVE",
    });
    expect(result.page).toBe(2);
    expect(result.pageCount).toBe(3);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 10, take: 10 }));
  });
});
