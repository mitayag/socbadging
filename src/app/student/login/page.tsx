import Link from "next/link";
import { Suspense } from "react";

import { LoginForm } from "@/components/auth/login-form";
import { BrandLockup } from "@/components/layout/brand-lockup";

export const metadata = {
  title: "Student Sign In · HAU SOC Badging System",
};

export default function StudentLoginPage() {
  return (
    <main className="auth-page student-auth-page">
      <section className="auth-brand">
        <div className="auth-brand-header">
          <BrandLockup priority variant="login" />
        </div>
        <div>
          <span className="student-portal-eyebrow">Student Portal</span>
          <h1>Your Achievements, Verified.</h1>
          <p>
            Sign in to view badges earned through Holy Angel University School of Computing courses,
            download credentials, and share public verification links.
          </p>
        </div>
        <small>Holy Angel University · School of Computing</small>
      </section>
      <section className="auth-panel" aria-labelledby="student-login-heading">
        <div className="auth-card">
          <span className="eyebrow">Student Access</span>
          <h2 id="student-login-heading">Welcome, Student</h2>
          <p>Sign in with your student account to open your credential wallet.</p>
          <Suspense>
            <LoginForm portal="student" />
          </Suspense>
          <p className="auth-help">
            First time here? Use the activation link sent to your institutional email. If the link
            expired, contact your instructor or the SOC administrator.
          </p>
          <div className="auth-links">
            <Link href="/student/recover">Forgot password?</Link>
            <Link href="/login">Staff sign-in</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
