import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthorizationError } from "@/modules/identity/policies/authorization";

const mocks = vi.hoisted(() => ({
  assignmentFindMany: vi.fn(),
  assignmentFindFirst: vi.fn(),
  assignmentFindUnique: vi.fn(),
  assignmentCreate: vi.fn(),
  assignmentDelete: vi.fn(),
  assignmentCount: vi.fn(),
  grantFindMany: vi.fn(),
  grantCount: vi.fn(),
  roleFindUnique: vi.fn(),
  roleCreate: vi.fn(),
  roleUpdate: vi.fn(),
  roleDelete: vi.fn(),
  userFind: vi.fn(),
  userFindMany: vi.fn(),
  departmentFind: vi.fn(),
  permissionDeleteMany: vi.fn(),
  audit: vi.fn(),
}));

const tx = {
  facultyRole: { create: mocks.roleCreate, update: mocks.roleUpdate, delete: mocks.roleDelete },
  facultyRolePermission: { deleteMany: mocks.permissionDeleteMany },
  facultyRoleAssignment: { create: mocks.assignmentCreate, delete: mocks.assignmentDelete },
  auditLog: { create: mocks.audit },
};

vi.mock("@/platform/db/prisma", () => ({
  prisma: {
    facultyPermissionGrant: { findMany: mocks.grantFindMany, count: mocks.grantCount },
    facultyRoleAssignment: {
      findMany: mocks.assignmentFindMany,
      findFirst: mocks.assignmentFindFirst,
      findUniqueOrThrow: mocks.assignmentFindUnique,
      create: mocks.assignmentCreate,
      delete: mocks.assignmentDelete,
      count: mocks.assignmentCount,
    },
    facultyRole: {
      findUniqueOrThrow: mocks.roleFindUnique,
      create: mocks.roleCreate,
      update: mocks.roleUpdate,
      delete: mocks.roleDelete,
    },
    user: { findUniqueOrThrow: mocks.userFind, findMany: mocks.userFindMany },
    department: { findUniqueOrThrow: mocks.departmentFind },
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  },
}));

import {
  assignFacultyRole,
  createFacultyRole,
  deleteFacultyRole,
  getReviewScope,
  hasInstitutionPermission,
  hasPermission,
} from "./faculty-permission-service";

const admin = { id: "admin-1", name: "Admin", email: "admin@example.edu", role: "ADMIN" as const };
const faculty = {
  id: "faculty-1",
  name: "Faculty",
  email: "faculty@example.edu",
  role: "FACULTY" as const,
};
const staff = {
  id: "staff-1",
  name: "Staff",
  email: "staff@example.edu",
  role: "STAFF" as const,
};

describe("faculty permission resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assignmentFindMany.mockResolvedValue([]);
    mocks.grantFindMany.mockResolvedValue([]);
    mocks.assignmentCount.mockResolvedValue(0);
    mocks.grantCount.mockResolvedValue(0);
    mocks.assignmentFindFirst.mockResolvedValue(null);
    mocks.assignmentCreate.mockResolvedValue({ id: "assignment-1" });
    mocks.assignmentDelete.mockResolvedValue({ id: "assignment-1" });
    mocks.assignmentFindUnique.mockResolvedValue({
      id: "assignment-1",
      userId: "faculty-1",
      roleId: "role-1",
      scope: "SCHOOL",
      departmentId: null,
    });
    mocks.roleFindUnique.mockResolvedValue({
      id: "role-1",
      slug: "badge-approver",
      isProtected: false,
      isSystem: false,
      _count: { assignments: 0 },
    });
    mocks.roleCreate.mockResolvedValue({ id: "role-1", permissions: [] });
    mocks.userFind.mockResolvedValue({ id: "faculty-1", role: "FACULTY", status: "ACTIVE" });
    mocks.departmentFind.mockResolvedValue({ id: "dept-1", status: "ACTIVE" });
  });

  it("grants all permissions to Administrators and none to unassigned faculty", async () => {
    expect(await hasPermission(admin, "badge.proposal.approve")).toBe(true);
    expect(await hasPermission(faculty, "badge.proposal.approve")).toBe(false);
  });

  it("evaluates SCHOOL, DEPARTMENT and OWN scopes", async () => {
    mocks.assignmentFindMany.mockResolvedValueOnce([{ scope: "SCHOOL", departmentId: null }]);
    expect(await hasPermission(faculty, "badge.proposal.review")).toBe(true);

    mocks.assignmentFindMany.mockResolvedValueOnce([
      { scope: "DEPARTMENT", departmentId: "dept-1" },
    ]);
    expect(await hasPermission(faculty, "badge.proposal.review", { departmentId: "dept-1" })).toBe(
      true,
    );
    expect(await hasPermission(faculty, "badge.proposal.review", { departmentId: "dept-2" })).toBe(
      false,
    );

    mocks.assignmentFindMany.mockResolvedValueOnce([{ scope: "OWN", departmentId: null }]);
    expect(
      await hasPermission(faculty, "badge.proposal.review", { ownerUserId: "faculty-1" }),
    ).toBe(true);
    expect(
      await hasPermission(faculty, "badge.proposal.review", { ownerUserId: "faculty-2" }),
    ).toBe(false);
  });

  it("supports COURSE-scoped grants and review scopes", async () => {
    mocks.grantFindMany.mockResolvedValue([
      { scope: "COURSE", departmentId: null, courseId: "course-1", classId: null },
    ]);
    expect(await hasPermission(faculty, "badge.proposal.review", { courseId: "course-1" })).toBe(
      true,
    );
    expect(await hasPermission(faculty, "badge.proposal.review", { courseId: "course-2" })).toBe(
      false,
    );
    mocks.assignmentFindMany.mockResolvedValue([
      { scope: "COURSE", departmentId: null, courseId: "course-1" },
    ]);
    const scope = await getReviewScope(faculty);
    expect(scope.courseIds).toEqual(["course-1"]);
  });

  it("supports individual CLASS-scoped grants", async () => {
    mocks.grantFindMany.mockResolvedValue([
      { scope: "CLASS", departmentId: null, classId: "class-1" },
    ]);
    expect(await hasPermission(faculty, "badge.proposal.review", { classId: "class-1" })).toBe(
      true,
    );
    expect(await hasPermission(faculty, "badge.proposal.review", { classId: "class-2" })).toBe(
      false,
    );
  });

  it("computes review scopes for delegated queues", async () => {
    mocks.assignmentFindMany.mockResolvedValue([
      { scope: "DEPARTMENT", departmentId: "dept-1" },
      { scope: "OWN", departmentId: null },
    ]);
    const scope = await getReviewScope(faculty);
    expect(scope.any).toBe(true);
    expect(scope.school).toBe(false);
    expect(scope.own).toBe(true);
    expect(scope.departmentIds).toEqual(["dept-1"]);
  });

  it("rejects unknown permissions and reserved Administrator roles", async () => {
    await expect(
      createFacultyRole(admin, { name: "Bad Role", permissions: ["not.a.real.permission"] }),
    ).rejects.toThrow("Unknown permission");
    await expect(
      createFacultyRole(admin, { name: "Administrator", slug: "administrator" }),
    ).rejects.toThrow("protected");
  });

  it("blocks non-administrators from role administration", async () => {
    await expect(
      createFacultyRole(faculty, { name: "Custom", permissions: [] }),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(deleteFacultyRole(faculty, "role-1")).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("protects system roles and roles with active assignments from deletion", async () => {
    mocks.roleFindUnique.mockResolvedValueOnce({
      id: "role-1",
      isProtected: false,
      isSystem: true,
      _count: { assignments: 0 },
    });
    await expect(deleteFacultyRole(admin, "role-1")).rejects.toThrow("cannot be deleted");

    mocks.roleFindUnique.mockResolvedValueOnce({
      id: "role-1",
      isProtected: false,
      isSystem: false,
      _count: { assignments: 2 },
    });
    await expect(deleteFacultyRole(admin, "role-1")).rejects.toThrow("assigned to an account");
  });

  it("prevents assigning protected Administrator roles and invalid scopes", async () => {
    mocks.roleFindUnique.mockResolvedValueOnce({
      id: "role-admin",
      slug: "administrator",
      isProtected: true,
      isSystem: true,
      _count: { assignments: 0 },
    });
    await expect(
      assignFacultyRole(admin, {
        userId: "faculty-1",
        roleId: "role-admin",
        scope: "SCHOOL",
        departmentId: "",
      }),
    ).rejects.toThrow("cannot be assigned");

    mocks.roleFindUnique.mockResolvedValueOnce({
      id: "role-1",
      slug: "badge-approver",
      isProtected: false,
      isSystem: false,
      _count: { assignments: 0 },
    });
    await expect(
      assignFacultyRole(admin, {
        userId: "faculty-1",
        roleId: "role-1",
        scope: "DEPARTMENT",
        departmentId: "",
      }),
    ).rejects.toThrow("department is required");
  });

  it("allows active Staff accounts to receive delegated custom roles", async () => {
    mocks.userFind.mockResolvedValue({ id: "staff-1", role: "STAFF", status: "ACTIVE" });
    mocks.roleFindUnique.mockResolvedValueOnce({
      id: "role-1",
      slug: "course-catalog-encoder",
      isProtected: false,
      isSystem: false,
      _count: { assignments: 0 },
    });
    await expect(
      assignFacultyRole(admin, {
        userId: "staff-1",
        roleId: "role-1",
        scope: "SCHOOL",
        departmentId: "",
      }),
    ).resolves.toEqual({ id: "assignment-1" });
  });

  it("rejects class-scoped roles for Staff accounts", async () => {
    mocks.userFind.mockResolvedValue({ id: "staff-1", role: "STAFF", status: "ACTIVE" });
    mocks.roleFindUnique.mockResolvedValueOnce({
      id: "role-1",
      slug: "course-catalog-encoder",
      isProtected: false,
      isSystem: false,
      _count: { assignments: 0 },
    });
    await expect(
      assignFacultyRole(admin, {
        userId: "staff-1",
        roleId: "role-1",
        scope: "CLASS",
        classId: "",
      }),
    ).rejects.toThrow("Class-scoped roles require Faculty");
  });

  it("resolves delegated permissions for Staff accounts", async () => {
    mocks.assignmentFindMany.mockResolvedValueOnce([{ scope: "SCHOOL", departmentId: null }]);
    expect(await hasPermission(staff, "catalog.view")).toBe(true);
    mocks.assignmentFindMany.mockResolvedValueOnce([]);
    expect(await hasPermission(staff, "catalog.view")).toBe(false);
  });

  it("requires an explicit SCHOOL assignment for institution-wide resources", async () => {
    mocks.assignmentCount.mockResolvedValueOnce(1);
    expect(await hasInstitutionPermission(staff, "catalog.view")).toBe(true);
    mocks.assignmentCount.mockResolvedValueOnce(0);
    mocks.grantCount.mockResolvedValueOnce(0);
    expect(await hasInstitutionPermission(staff, "catalog.view")).toBe(false);
  });
});
