"use client";

import { useRouter } from "next/navigation";

export function SignOutButton({
  className = "text-button",
  destination = "/login",
  onSignedOut,
  role,
}: {
  className?: string;
  destination?: "/login" | "/student/login";
  onSignedOut?: () => void;
  role?: "menuitem";
}) {
  const router = useRouter();
  return (
    <button
      className={className}
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        onSignedOut?.();
        router.push(destination);
        router.refresh();
      }}
      role={role}
      type="button"
    >
      Sign Out
    </button>
  );
}
