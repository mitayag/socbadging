import type { ReactNode } from "react";
import type { Actor } from "@/modules/identity/types";
import {
  hasInstitutionPermission,
  hasPermission,
} from "@/modules/access/services/faculty-permission-service";
import { getFacultySupportAccess } from "@/modules/faculty/services/faculty-support-service";
import { SidebarContent } from "./sidebar-content";
import { MobileNavigation } from "./mobile-navigation";
import type { NavigationCapabilities } from "./navigation";
import { UserMenu } from "./user-menu";

export async function AppShell({
  actor,
  children,
  title = "Dashboard",
}: {
  actor: Actor;
  children: ReactNode;
  title?: string;
}) {
  const capabilities: NavigationCapabilities =
    actor.role === "STUDENT"
      ? {}
      : actor.role === "STAFF"
        ? {
            catalog: await hasInstitutionPermission(actor, "catalog.view"),
            monitoring: await hasPermission(actor, "monitoring.view"),
            library:
              (await hasPermission(actor, "badge.library.view")) ||
              (await hasPermission(actor, "badge.proposal.review")),
            facultySupport: (await getFacultySupportAccess(actor)).canAccess,
          }
        : { facultySupport: (await getFacultySupportAccess(actor)).canAccess };
  return (
    <div className="app-frame">
      <aside className="desktop-sidebar">
        <SidebarContent actor={actor} capabilities={capabilities} />
      </aside>
      <div className="app-column">
        <header className="topbar">
          <MobileNavigation actor={actor} capabilities={capabilities} />
          <span className="page-title">{title}</span>
          <UserMenu actor={actor} />
        </header>
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
