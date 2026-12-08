import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthorizationError } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";

const state = vi.hoisted(() => ({
  lockedClass: {
    id: "class-1",
    ownerUserId: "faculty-1",
    status: "ACTIVE" as "ACTIVE" | "ARCHIVED",
    deletedAt: null as Date | null,
  },
  storedClass: {
    ownerUserId: "faculty-1",
    deletedAt: null as Date | null,
  },
  issuanceCount: 0,
  pendingBatchCount: 0,
  pendingReservationCount: 0,
  classCount: vi.fn(),
  classFindMany: vi.fn(),
  classUpdate: vi.fn(),
  classFindUniqueOrThrow: vi.fn(),
  auditCreate: vi.fn(),
  badgeIssuanceCount: vi.fn(),
  issuanceBatchCount: vi.fn(),
  reservationCount: vi.fn(),
  queryRaw: vi.fn(),
  transaction: vi.fn(),
}));

const tx = {
  $queryRaw: state.queryRaw,
  class: { update: state.classUpdate, findUniqueOrThrow: state.classFindUniqueOrThrow },
  badgeIssuance: { count: state.badgeIssuanceCount },
  issuanceBatch: { count: state.issuanceBatchCount },
  issuanceTupleReservation: { count: state.reservationCount },
  auditLog: { create: state.auditCreate },
};

vi.mock("@/platform/db/prisma", () => ({
  prisma: {
    class: {
      count: state.classCount,
      findMany: state.classFindMany,
      findUniqueOrThrow: state.classFindUniqueOrThrow,
    },
    $transaction: state.transaction,
  },
}));

import {
  ClassDeletionBlockedError,
  deleteClass,
  listArchivedClasses,
  listClasses,
  restoreClass,
  setClassStatus,
} from "./class-service";

const faculty: Actor = {
  id: "faculty-1",
  name: "Faculty One",
  email: "faculty1@example.edu",
  role: "FACULTY",
};
const otherFaculty: Actor = {
  id: "faculty-2",
  name: "Faculty Two",
  email: "faculty2@example.edu",
  role: "FACULTY",
};
const admin: Actor = { id: "admin-1", name: "Admin", email: "admin@example.edu", role: "ADMIN" };

describe("class lifecycle service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    state.transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    state.lockedClass = {
      id: "class-1",
      ownerUserId: "faculty-1",
      status: "ACTIVE",
      deletedAt: null,
    };
    state.storedClass = { ownerUserId: "faculty-1", deletedAt: null };
    state.issuanceCount = 0;
    state.pendingBatchCount = 0;
    state.pendingReservationCount = 0;
    state.queryRaw.mockResolvedValue([state.lockedClass]);
    state.badgeIssuanceCount.mockResolvedValue(0);
    state.issuanceBatchCount.mockResolvedValue(0);
    state.reservationCount.mockResolvedValue(0);
    state.classCount.mockResolvedValue(1);
    state.classFindMany.mockResolvedValue([]);
    state.classUpdate.mockResolvedValue({ id: "class-1" });
    state.classFindUniqueOrThrow.mockResolvedValue(state.storedClass);
    state.auditCreate.mockResolvedValue({});
  });

  it("lists active, non-deleted classes only", async () => {
    await listClasses(faculty, "networks", 1, { pageSize: 10, sort: "title" });

    const where = state.classCount.mock.calls[0]![0].where;
    expect(where).toMatchObject({
      status: "ACTIVE",
      deletedAt: null,
      ownerUserId: "faculty-1",
    });
    expect(where.status).not.toBe("ARCHIVED");
    expect(state.classFindMany.mock.calls[0]![0].where).toMatchObject({ status: "ACTIVE" });
  });

  it("lists archived classes separately with owner scope and filters", async () => {
    await listArchivedClasses(
      faculty,
      { query: "networks", academicYear: "2026-2027", term: "First Semester" },
      1,
      { pageSize: 10, sort: "issuance" },
    );

    const where = state.classCount.mock.calls[0]![0].where;
    expect(where).toMatchObject({
      status: "ARCHIVED",
      deletedAt: null,
      ownerUserId: "faculty-1",
      academicYear: "2026-2027",
      term: "First Semester",
    });
    expect(state.classCount.mock.calls[0]![0].where.OR).toBeDefined();
  });

  it("allows Administrators to read the full archived scope", async () => {
    await listArchivedClasses(admin, {}, 1);

    const where = state.classCount.mock.calls[0]![0].where;
    expect(where.ownerUserId).toBeUndefined();
  });

  it("rejects deletion when any badge issuance history exists", async () => {
    state.badgeIssuanceCount.mockResolvedValue(3);

    await expect(deleteClass(faculty, "class-1")).rejects.toBeInstanceOf(ClassDeletionBlockedError);
    expect(state.classUpdate).not.toHaveBeenCalled();
    expect(state.auditCreate).not.toHaveBeenCalled();
  });

  it("rejects deletion when a pending batch or tuple reservation is in progress", async () => {
    state.pendingBatchCount = 1;
    state.issuanceBatchCount.mockResolvedValue(1);

    await expect(deleteClass(faculty, "class-1")).rejects.toBeInstanceOf(ClassDeletionBlockedError);
    expect(state.classUpdate).not.toHaveBeenCalled();
  });

  it("soft-deletes an eligible class and records an audit event", async () => {
    await deleteClass(faculty, "class-1");

    expect(state.classUpdate).toHaveBeenCalledWith({
      where: { id: "class-1" },
      data: { status: "ARCHIVED", deletedAt: expect.any(Date) },
    });
    expect(state.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "class.deleted",
        entityType: "Class",
        entityId: "class-1",
      }),
    });
  });

  it("rejects deletion by a Faculty member outside the class owner scope", async () => {
    await expect(deleteClass(otherFaculty, "class-1")).rejects.toBeInstanceOf(AuthorizationError);
    expect(state.classUpdate).not.toHaveBeenCalled();
  });

  it("rejects class deletion by an Administrator", async () => {
    await expect(deleteClass(admin, "class-1")).rejects.toBeInstanceOf(AuthorizationError);
    expect(state.classUpdate).not.toHaveBeenCalled();
  });

  it("restores an archived class and records the reopen audit event", async () => {
    state.storedClass = { ownerUserId: "faculty-1", deletedAt: null };
    state.classUpdate.mockResolvedValue({ id: "class-1", status: "ACTIVE" });

    await restoreClass(faculty, "class-1");

    expect(state.classUpdate).toHaveBeenCalledWith({
      where: { id: "class-1" },
      data: { status: "ACTIVE" },
    });
    expect(state.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "class.reopened" }),
    });
  });

  it("does not archive or restore a deleted class", async () => {
    state.storedClass = { ownerUserId: "faculty-1", deletedAt: new Date() };
    state.classFindUniqueOrThrow.mockResolvedValue(state.storedClass);

    await expect(setClassStatus(faculty, "class-1", "ACTIVE")).rejects.toThrow(
      "Deleted classes cannot be archived or restored.",
    );
    expect(state.classUpdate).not.toHaveBeenCalled();
  });
});
