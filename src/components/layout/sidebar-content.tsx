"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { Actor } from "@/modules/identity/types";
import { BrandLockup } from "./brand-lockup";
import { getNavigationItems, type NavigationCapabilities } from "./navigation";

export function SidebarContent({
  actor,
  onNavigate,
  capabilities,
}: {
  actor: Actor;
  onNavigate?: () => void;
  capabilities?: NavigationCapabilities;
}) {
  const pathname = usePathname() ?? "";
  return (
    <div className="sidebar-content">
      <div className="brand">
        <BrandLockup />
      </div>
      <nav aria-label="Primary Navigation" className="primary-nav">
        {getNavigationItems(actor.role, capabilities).map(({ label, href, icon: Icon, phase }) => {
          const active =
            phase === "available" && (pathname === href || pathname.startsWith(`${href}/`));
          return (
            <Link
              aria-current={active ? "page" : undefined}
              aria-disabled={phase === "future"}
              className={active ? "nav-link active" : "nav-link"}
              href={href}
              key={label}
              onClick={onNavigate}
            >
              <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {phase === "future" ? (
                <span className="sr-only"> (available in a later phase)</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="sidebar-footer">
        <span>HAU School of Computing</span>
        <small>Secure credential foundations</small>
      </div>
    </div>
  );
}
