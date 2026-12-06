import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandLockup } from "@/components/layout/brand-lockup";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

import { changeRequiredStaffPasswordAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Choose a New Password · HAU SOC Badging System",
};

const errors: Record<string, string> = {
  mismatch: "The passwords do not match.",
  current: "Your current temporary password is incorrect.",
  expired:
    "Your temporary password has expired. Contact an authorized administrator or faculty support personnel for a fresh reset.",
  policy: "Use a new password between 14 and 200 characters.",
};

export default async function RequiredStaffPasswordChangePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student/change-password");
  if (!actor.mustChangePassword) redirect("/dashboard");
  const query = await searchParams;
  const error = query.error ? errors[query.error] : null;

  return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="auth-brand-header">
          <BrandLockup priority variant="login" />
        </div>
        <div>
          <h1>Replace Your Temporary Password</h1>
          <p>
            Your access is limited until you establish a new permanent password. Replace the
            temporary password before continuing.
          </p>
        </div>
        <small>Authorized personnel only</small>
      </section>
      <section className="auth-panel" aria-labelledby="required-staff-password-heading">
        <div className="auth-card">
          <h2 id="required-staff-password-heading">Choose a New Password</h2>
          <p>
            Hello {actor.name}, enter your temporary password and choose a new permanent password.
          </p>
          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}
          <form action={changeRequiredStaffPasswordAction}>
            <label className="field">
              Current Temporary Password
              <input
                autoComplete="current-password"
                maxLength={200}
                name="currentPassword"
                required
                type="password"
              />
            </label>
            <label className="field">
              New Password
              <input
                autoComplete="new-password"
                maxLength={200}
                minLength={14}
                name="newPassword"
                required
                type="password"
              />
            </label>
            <label className="field">
              Confirm New Password
              <input
                autoComplete="new-password"
                maxLength={200}
                minLength={14}
                name="confirmPassword"
                required
                type="password"
              />
            </label>
            <p className="muted">Use at least 14 characters.</p>
            <button className="primary-button" type="submit">
              Update Password
            </button>
          </form>
          <Link className="text-button" href="/login">
            Return to sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
