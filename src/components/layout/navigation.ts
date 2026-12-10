import {
  Archive,
  Award,
  Bell,
  BookOpen,
  ClipboardList,
  Gauge,
  GraduationCap,
  Library,
  Building2,
  ShieldCheck,
  LifeBuoy,
  BookMarked,
  CalendarDays,
  CalendarRange,
  Settings,
  UserRound,
  Users,
} from "lucide-react";

import type { Role } from "@/modules/identity/types";

export type NavigationItem = {
  label: string;
  href: string;
  icon: typeof Gauge;
  phase: "available" | "future";
};

export type NavigationCapabilities = {
  facultySupport?: boolean;
  catalog?: boolean;
  monitoring?: boolean;
  library?: boolean;
};

const dashboard: NavigationItem = {
  label: "Dashboard",
  href: "/dashboard",
  icon: Gauge,
  phase: "available",
};
const adminItems: NavigationItem[] = [
  { label: "Course Catalog", href: "/catalog", icon: BookMarked, phase: "available" },
  { label: "Academic Years", href: "/academic-years", icon: CalendarDays, phase: "available" },
  { label: "Academic Terms", href: "/academic-terms", icon: CalendarRange, phase: "available" },
  { label: "Badge Library", href: "/library", icon: Library, phase: "available" },
  {
    label: "Badge Issuance Monitoring",
    href: "/monitoring",
    icon: ClipboardList,
    phase: "available",
  },
  { label: "Departments", href: "/departments", icon: Building2, phase: "available" },
  { label: "Backup & Restore", href: "/backups", icon: Settings, phase: "available" },
  {
    label: "Roles & Permissions",
    href: "/roles-permissions",
    icon: ShieldCheck,
    phase: "available",
  },
  { label: "Faculty Support", href: "/faculty-support", icon: LifeBuoy, phase: "available" },
  { label: "Notifications", href: "/notifications", icon: Bell, phase: "available" },
  {
    label: "Faculty Management",
    href: "/faculty",
    icon: Users,
    phase: "available",
  },
  {
    label: "Staff Management",
    href: "/staff",
    icon: Users,
    phase: "available",
  },
  {
    label: "Students",
    href: "/students",
    icon: GraduationCap,
    phase: "available",
  },
  { label: "Audit Logs", href: "/audit-logs", icon: ClipboardList, phase: "available" },
  { label: "Settings", href: "/settings", icon: Settings, phase: "available" },
];
const classes: NavigationItem = {
  label: "Classes",
  href: "/classes",
  icon: BookOpen,
  phase: "available",
};
const archivedClasses: NavigationItem = {
  label: "Archived Classes",
  href: "/classes/archived",
  icon: Archive,
  phase: "available",
};
const issuedBadges: NavigationItem = {
  label: "Issued Badges",
  href: "/issued",
  icon: Award,
  phase: "available",
};
const profile: NavigationItem = {
  label: "My Profile",
  href: "/profile",
  icon: UserRound,
  phase: "available",
};
const account: NavigationItem = {
  label: "My Account",
  href: "/account",
  icon: UserRound,
  phase: "available",
};
const studentItems: NavigationItem[] = [
  { label: "Overview", href: "/student", icon: Gauge, phase: "available" },
  { label: "My Badges", href: "/student/badges", icon: Award, phase: "available" },
  { label: "Notifications", href: "/student/notifications", icon: Bell, phase: "available" },
  { label: "Profile", href: "/student/profile", icon: UserRound, phase: "available" },
  { label: "Help", href: "/student/help", icon: BookOpen, phase: "available" },
];

export function getNavigationItems(
  role: Role,
  capabilities: NavigationCapabilities = {},
): NavigationItem[] {
  if (role === "STUDENT") return studentItems;
  if (role === "STAFF") {
    return [
      dashboard,
      ...(capabilities.catalog
        ? [
            {
              label: "Course Catalog",
              href: "/catalog",
              icon: BookMarked,
              phase: "available" as const,
            },
          ]
        : []),
      ...(capabilities.library
        ? [{ label: "Badge Library", href: "/library", icon: Library, phase: "available" as const }]
        : []),
      ...(capabilities.monitoring
        ? [
            {
              label: "Badge Issuance Monitoring",
              href: "/monitoring",
              icon: ClipboardList,
              phase: "available" as const,
            },
          ]
        : []),
      ...(capabilities.facultySupport
        ? [
            {
              label: "Faculty Support",
              href: "/faculty-support",
              icon: LifeBuoy,
              phase: "available" as const,
            },
          ]
        : []),
      account,
    ];
  }
  return role === "ADMIN"
    ? [dashboard, classes, archivedClasses, issuedBadges, ...adminItems]
    : [
        dashboard,
        classes,
        archivedClasses,
        issuedBadges,
        { label: "Badge Library", href: "/library", icon: Library, phase: "available" },
        {
          label: "Badge Issuance Monitoring",
          href: "/monitoring",
          icon: ClipboardList,
          phase: "available",
        },
        ...(capabilities.facultySupport
          ? [
              {
                label: "Faculty Support",
                href: "/faculty-support",
                icon: LifeBuoy,
                phase: "available" as const,
              },
            ]
          : []),
        profile,
      ];
}

export function getClassTabs(
  classId: string,
  active: "students" | "badges" | "issued" | "settings",
) {
  return [
    { label: "Students", href: `/classes/${classId}/students`, active: active === "students" },
    { label: "Badges", href: `/classes/${classId}/badges`, active: active === "badges" },
    { label: "Issued", href: `/classes/${classId}/issued`, active: active === "issued" },
    { label: "Settings", href: `/classes/${classId}/settings`, active: active === "settings" },
  ];
}
