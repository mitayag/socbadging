import Link from "next/link";

import { BrandLockup } from "@/components/layout/brand-lockup";

import { requestStaffRecoveryAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Staff Account Recovery · HAU SOC Badging System",
};

export default async function StaffRecoveryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="auth-brand-header">
          <BrandLockup priority variant="login" />
        </div>
        <div>
          <h1>Staff Account Recovery</h1>
          <p>Request a single-use password reset link for your registered institutional email.</p>
        </div>
        <small>Authorized faculty only</small>
      </section>
      <section className="auth-panel" aria-labelledby="staff-recovery-heading">
        <div className="auth-card">
          <h2 id="staff-recovery-heading">Recover Staff Access</h2>
          {query.notice === "sent" ? (
            <p className="auth-success" role="status">
              If an eligible staff account matches, a password reset email has been sent. The link
              expires shortly and can be used once.
            </p>
          ) : null}
          <form action={requestStaffRecoveryAction}>
            <label className="field">
              Institutional Email
              <input autoComplete="email" name="email" required type="email" />
            </label>
            <button className="primary-button" type="submit">
              Send Reset Email
            </button>
          </form>
          <Link className="text-button" href="/login">
            Return to staff sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
