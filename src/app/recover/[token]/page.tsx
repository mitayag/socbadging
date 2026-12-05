import Link from "next/link";

import { BrandLockup } from "@/components/layout/brand-lockup";
import { getStaffPasswordResetInfo } from "@/modules/identity/services/staff-password-recovery";

import { resetStaffPasswordAction } from "../actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Choose a New Staff Password · HAU SOC Badging System",
};

const errors: Record<string, string> = {
  mismatch: "The passwords do not match.",
  invalid: "This recovery link is invalid, expired, or already used.",
};

export default async function StaffRecoveryResetPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const info = await getStaffPasswordResetInfo(token);
  const error = query.error ? errors[query.error] : null;
  return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="auth-brand-header">
          <BrandLockup priority variant="login" />
        </div>
        <div>
          <h1>Choose a New Password</h1>
          <p>Your staff recovery link is short-lived and can be used once.</p>
        </div>
        <small>Authorized faculty only</small>
      </section>
      <section className="auth-panel" aria-labelledby="staff-reset-heading">
        <div className="auth-card">
          <h2 id="staff-reset-heading">Reset Staff Password</h2>
          {info ? (
            <>
              <p>Hello {info.firstName}, choose a new password for your staff account.</p>
              {error ? (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              ) : null}
              <form action={resetStaffPasswordAction}>
                <input name="token" type="hidden" value={token} />
                <label className="field">
                  New Password
                  <input
                    autoComplete="new-password"
                    maxLength={200}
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
                    maxLength={200}
                    minLength={14}
                    name="confirmPassword"
                    required
                    type="password"
                  />
                </label>
                <button className="primary-button" type="submit">
                  Reset Password
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="auth-error" role="alert">
                This recovery link is invalid, expired, or already used.
              </p>
              <Link className="text-button" href="/recover">
                Request a new recovery link
              </Link>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
