import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandLockup } from "@/components/layout/brand-lockup";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

import { activateFacultyAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function FacultyActivatePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (actor) redirect("/dashboard");
  const { token } = await params;
  const query = await searchParams;
  return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="auth-brand-header">
          <BrandLockup priority variant="login" />
        </div>
        <div>
          <h1>Faculty Account Activation</h1>
          <p>Establish your permanent password for the HAU SOC Digital Skills Badging System.</p>
        </div>
        <small>School of Computing · Holy Angel University</small>
      </section>
      <section className="auth-panel" aria-labelledby="faculty-activation-heading">
        <div className="auth-card">
          <h2 id="faculty-activation-heading">Activate Faculty Account</h2>
          <p>This single-use link expires 48 hours after it was issued.</p>
          {query.error ? (
            <p className="auth-error" role="alert">
              {query.error === "mismatch"
                ? "Passwords do not match."
                : "This activation link is invalid, expired or already used."}
            </p>
          ) : null}
          <form action={activateFacultyAction}>
            <input name="token" type="hidden" value={token} />
            <label className="field">
              New Password
              <input
                autoComplete="new-password"
                minLength={14}
                name="password"
                required
                type="password"
              />
            </label>
            <label className="field">
              Confirm New Password
              <input
                autoComplete="new-password"
                minLength={14}
                name="confirmPassword"
                required
                type="password"
              />
            </label>
            <button className="primary-button">Activate Account</button>
          </form>
          <p className="auth-help">
            Need help? Coordinate with your Chairperson, Program Coordinator or the Office of the
            Dean.
          </p>
          <Link href="/login">Back to staff sign-in</Link>
        </div>
      </section>
    </main>
  );
}
