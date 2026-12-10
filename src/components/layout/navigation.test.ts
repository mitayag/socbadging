import { describe, expect, it } from "vitest";

import { getClassTabs, getNavigationItems } from "./navigation";

describe("getNavigationItems", () => {
  it("includes Administrator-only destinations for an Administrator", () => {
    expect(getNavigationItems("ADMIN").map((item) => item.label)).toEqual([
      "Dashboard",
      "Classes",
      "Archived Classes",
      "Issued Badges",
      "Course Catalog",
      "Academic Years",
      "Academic Terms",
      "Badge Library",
      "Badge Issuance Monitoring",
      "Departments",
      "Backup & Restore",
      "Roles & Permissions",
      "Faculty Support",
      "Notifications",
      "Faculty Management",
      "Staff Management",
      "Students",
      "Audit Logs",
      "Settings",
    ]);
  });

  it("does not expose Administrator-only destinations to Faculty", () => {
    expect(getNavigationItems("FACULTY").map((item) => item.label)).toEqual([
      "Dashboard",
      "Classes",
      "Archived Classes",
      "Issued Badges",
      "Badge Library",
      "Badge Issuance Monitoring",
      "My Profile",
    ]);
    expect(getNavigationItems("FACULTY").some((item) => item.label === "Faculty Support")).toBe(
      false,
    );
    expect(
      getNavigationItems("FACULTY", { facultySupport: true }).map((item) => item.label),
    ).toContain("Faculty Support");
    expect(getNavigationItems("FACULTY").some((item) => item.label === "Faculty Management")).toBe(
      false,
    );
    expect(getNavigationItems("FACULTY").some((item) => item.label === "Course Catalog")).toBe(
      false,
    );
    expect(getNavigationItems("FACULTY").some((item) => item.label === "Departments")).toBe(false);
    expect(getNavigationItems("FACULTY").some((item) => item.label === "Roles & Permissions")).toBe(
      false,
    );
  });

  it("shows Faculty Support only when the effective support capability is present", () => {
    expect(
      getNavigationItems("FACULTY", { facultySupport: false }).some(
        (item) => item.label === "Faculty Support",
      ),
    ).toBe(false);
    expect(
      getNavigationItems("FACULTY", { facultySupport: true }).find(
        (item) => item.label === "Faculty Support",
      ),
    ).toMatchObject({ href: "/faculty-support", phase: "available" });
    expect(
      getNavigationItems("ADMIN", { facultySupport: false }).some(
        (item) => item.label === "Faculty Support",
      ),
    ).toBe(true);
  });

  it("makes Issued Badges available to both authenticated roles", () => {
    for (const role of ["ADMIN", "FACULTY"] as const) {
      expect(getNavigationItems(role).find((item) => item.label === "Issued Badges")).toMatchObject(
        {
          href: "/issued",
          phase: "available",
        },
      );
    }
  });

  it("shows Staff only their self-service and explicitly authorized modules", () => {
    expect(getNavigationItems("STAFF").map((item) => item.label)).toEqual([
      "Dashboard",
      "My Account",
    ]);
    expect(getNavigationItems("STAFF", { catalog: true }).map((item) => item.label)).toEqual([
      "Dashboard",
      "Course Catalog",
      "My Account",
    ]);
    const modules = getNavigationItems("STAFF", {
      catalog: true,
      monitoring: true,
      library: true,
      facultySupport: true,
    });
    expect(modules.map((item) => item.label)).toEqual([
      "Dashboard",
      "Course Catalog",
      "Badge Library",
      "Badge Issuance Monitoring",
      "Faculty Support",
      "My Account",
    ]);
    expect(modules.some((item) => item.label === "Classes")).toBe(false);
    expect(modules.some((item) => item.label === "Faculty Management")).toBe(false);
    expect(modules.some((item) => item.label === "Roles & Permissions")).toBe(false);
    expect(modules.some((item) => item.label === "Backup & Restore")).toBe(false);
  });

  it("exposes only student destinations to Students", () => {
    expect(getNavigationItems("STUDENT").map((item) => item.label)).toEqual([
      "Overview",
      "My Badges",
      "Notifications",
      "Profile",
      "Help",
    ]);
    expect(getNavigationItems("STUDENT").some((item) => item.label === "Settings")).toBe(false);
  });

  it("routes Administrator audit logs and settings to their available server-authorized pages", () => {
    const items = getNavigationItems("ADMIN");

    expect(items.find((item) => item.label === "Audit Logs")).toMatchObject({
      href: "/audit-logs",
      phase: "available",
    });
    expect(items.find((item) => item.label === "Settings")).toMatchObject({
      href: "/settings",
      phase: "available",
    });
    expect(items.find((item) => item.label === "Notifications")).toMatchObject({
      href: "/notifications",
      phase: "available",
    });
  });

  it("builds consistently ordered class tabs with the selected surface active", () => {
    const tabs = getClassTabs("class-1", "issued");

    expect(tabs.map((tab) => tab.label)).toEqual(["Students", "Badges", "Issued", "Settings"]);
    expect(tabs.find((tab) => tab.active)).toEqual({
      label: "Issued",
      href: "/classes/class-1/issued",
      active: true,
    });
  });

  it("routes the class Settings tab to its class-scoped settings surface", () => {
    expect(getClassTabs("class-1", "settings").find((tab) => tab.active)).toEqual({
      label: "Settings",
      href: "/classes/class-1/settings",
      active: true,
    });
  });
});
