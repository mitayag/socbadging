"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { Actor } from "@/modules/identity/types";
import { SidebarContent } from "./sidebar-content";
import type { NavigationCapabilities } from "./navigation";

export function MobileNavigation({
  actor,
  capabilities,
}: {
  actor: Actor;
  capabilities?: NavigationCapabilities;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) triggerRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
    });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        "a[href], button:not([disabled])",
      );
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <div className="mobile-menu">
      <button
        aria-controls="mobile-navigation-panel"
        aria-expanded={open}
        aria-label="Open navigation"
        className="mobile-menu-button"
        onClick={() => setOpen((value) => !value)}
        ref={triggerRef}
        type="button"
      >
        <Menu aria-hidden="true" size={22} />
      </button>
      {open ? (
        <>
          <button
            aria-label="Dismiss navigation"
            className="mobile-menu-backdrop"
            onClick={() => setOpen(false)}
            type="button"
          />
          <div
            aria-label="Navigation menu"
            aria-modal="true"
            className="mobile-menu-panel"
            id="mobile-navigation-panel"
            ref={panelRef}
            role="dialog"
            tabIndex={-1}
          >
            <div className="mobile-menu-panel-head">
              <span>Navigation</span>
              <button
                aria-label="Close navigation"
                className="mobile-menu-close"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            <SidebarContent
              actor={actor}
              capabilities={capabilities}
              onNavigate={() => setOpen(false)}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
