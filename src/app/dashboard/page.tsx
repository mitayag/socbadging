import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { DashboardStatCards } from "@/components/dashboard/stat-cards";
import { IssuanceTrend } from "@/components/dashboard/issuance-trend";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { RecentActivities } from "@/components/dashboard/recent-activities";
import { RecentIssuances } from "@/components/dashboard/recent-issuances";
import { getDashboardData } from "@/modules/dashboard/services/dashboard-service";
import { getMonitoringReport } from "@/modules/monitoring/services/monitoring-service";
import { getEffectivePermissions } from "@/modules/access/services/faculty-permission-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

export const dynamic = "force-dynamic";

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");

  if (actor.role === "STAFF") {
    const effective = await getEffectivePermissions(actor);
    const permissions = new Set(effective.flatMap((entry) => entry.permissions));
    const actions = [
      permissions.has("catalog.view")
        ? { href: "/catalog", label: "Course Catalog", description: "View and search courses." }
        : null,
      permissions.has("badge.library.view") || permissions.has("badge.proposal.review")
        ? {
            href: "/library",
            label: "Badge Library",
            description: "Browse the shared badge library.",
          }
        : null,
      permissions.has("monitoring.view")
        ? { href: "/monitoring", label: "Monitoring", description: "Review issuance monitoring." }
        : null,
      permissions.has("faculty.password.reset") ||
      permissions.has("faculty.suspend") ||
      permissions.has("faculty.reactivate") ||
      permissions.has("faculty.suspension.view")
        ? {
            href: "/faculty-support",
            label: "Faculty Support",
            description: "Support actions authorized for your scope.",
          }
        : null,
    ].filter((item): item is { href: string; label: string; description: string } => Boolean(item));
    return (
      <AppShell actor={actor} title="Dashboard">
        <section className="workspace-page dashboard-page">
          <header className="dashboard-hero">
            <span className="eyebrow">Staff Overview</span>
            <h1>Welcome back, {firstName(actor.name)}</h1>
            <p>
              Your Staff / Non-Faculty account does not include Faculty teaching or class-ownership
              privileges. Access to operational modules is limited to the custom roles assigned to
              you.
            </p>
          </header>
          {effective.length ? (
            <section className="panel" aria-labelledby="staff-roles-heading">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Delegated access</span>
                  <h2 id="staff-roles-heading">Assigned roles</h2>
                </div>
              </div>
              <div className="data-table-scroll" role="region" tabIndex={0}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Role</th>
                      <th scope="col">Scope</th>
                      <th scope="col">Scope Target</th>
                      <th scope="col">Permissions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {effective.map((entry) => (
                      <tr key={entry.assignmentId}>
                        <td>{entry.role}</td>
                        <td>{entry.scope}</td>
                        <td>
                          {entry.department?.name ??
                            (entry.course ? `${entry.course.code} · ${entry.course.title}` : "—")}
                        </td>
                        <td>{entry.permissions.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <p className="notice" role="status">
              No administrative responsibilities have been assigned to your account. Contact the SOC
              Administrator if you need access to a module.
            </p>
          )}
          {actions.length ? (
            <section className="panel" aria-labelledby="staff-actions-heading">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Authorized modules</span>
                  <h2 id="staff-actions-heading">Quick actions</h2>
                </div>
              </div>
              <div className="stat-grid">
                {actions.map((action) => (
                  <a className="stat-card" href={action.href} key={action.href}>
                    <span>{action.label}</span>
                    <small className="muted">{action.description}</small>
                  </a>
                ))}
              </div>
            </section>
          ) : null}
        </section>
      </AppShell>
    );
  }

  const params = await searchParams;
  const dashboard = await getDashboardData(actor, {
    issuancePage: Math.max(1, Number(params.issuancePage) || 1),
    activityPage: Math.max(1, Number(params.activityPage) || 1),
  });
  const roleLabel = actor.role === "ADMIN" ? "Administrator Overview" : "Faculty Overview";
  const monitoring =
    actor.role === "ADMIN"
      ? await getMonitoringReport(actor, { pageSize: 1 }).catch(() => null)
      : null;
  const recordHref = (target: { issuancePage?: number; activityPage?: number }) => {
    const query = new URLSearchParams();
    const issuancePage = target.issuancePage ?? dashboard.issuancePagination.page;
    const activityPage = target.activityPage ?? dashboard.activityPagination.page;
    if (issuancePage > 1) query.set("issuancePage", String(issuancePage));
    if (activityPage > 1) query.set("activityPage", String(activityPage));
    const suffix = query.toString();
    return suffix ? `/dashboard?${suffix}` : "/dashboard";
  };

  return (
    <AppShell actor={actor} title="Dashboard">
      <section className="workspace-page dashboard-page">
        <header className="dashboard-hero">
          <span className="eyebrow">{roleLabel}</span>
          <h1>Welcome back, {firstName(actor.name)}</h1>
          <p>
            {actor.role === "ADMIN"
              ? "A current view of faculty, classes, badge templates, and credential activity across the School of Computing."
              : "A current view of your classes, students, badge templates, and credential activity."}
          </p>
        </header>

        <DashboardStatCards
          role={dashboard.role}
          stats={dashboard.stats}
          trendTotal={dashboard.trend.reduce((sum, point) => sum + point.count, 0)}
        />

        {monitoring ? (
          <section className="panel dashboard-panel" aria-labelledby="monitoring-cards-heading">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Compliance</span>
                <h2 id="monitoring-cards-heading">Badge Issuance Monitoring</h2>
              </div>
              <a className="secondary-button" href="/monitoring">
                Open Monitoring
              </a>
            </div>
            <div className="stat-grid monitoring-dashboard-cards">
              <a className="stat-card" href="/monitoring">
                <span>Zero-issuance Faculty</span>
                <strong>{monitoring.dashboard.zeroIssuanceFaculty}</strong>
              </a>
              <a className="stat-card" href="/monitoring?status=OUTSTANDING">
                <span>Zero-issuance Classes</span>
                <strong>{monitoring.dashboard.zeroIssuanceClasses}</strong>
              </a>
              <a className="stat-card" href="/monitoring">
                <span>Outstanding Student-Badge Requirements</span>
                <strong>{monitoring.students.length}</strong>
              </a>
              <a className="stat-card" href="/monitoring?status=BADGE_NOT_ASSIGNED">
                <span>Required Badges Not Assigned</span>
                <strong>{monitoring.dashboard.unassignedBadges}</strong>
              </a>
              <a className="stat-card" href="/monitoring?status=OUTSTANDING">
                <span>Outstanding Eligible Recipients</span>
                <strong>{monitoring.students.length}</strong>
              </a>
              <a className="stat-card" href="/monitoring?status=OVERDUE">
                <span>Overdue Requirements</span>
                <strong>{monitoring.dashboard.overdueClasses}</strong>
              </a>
            </div>
          </section>
        ) : null}

        <div className="dashboard-split">
          <IssuanceTrend days={dashboard.trendDays} points={dashboard.trend} />
          <QuickActions actions={dashboard.quickActions} />
        </div>

        <RecentIssuances
          items={dashboard.recentIssuances}
          pagination={dashboard.issuancePagination}
          previousHref={
            dashboard.issuancePagination.hasPrevious
              ? recordHref({ issuancePage: dashboard.issuancePagination.page - 1 })
              : undefined
          }
          nextHref={
            dashboard.issuancePagination.hasNext
              ? recordHref({ issuancePage: dashboard.issuancePagination.page + 1 })
              : undefined
          }
        />
        <RecentActivities
          items={dashboard.recentActivities}
          pagination={dashboard.activityPagination}
          previousHref={
            dashboard.activityPagination.hasPrevious
              ? recordHref({ activityPage: dashboard.activityPagination.page - 1 })
              : undefined
          }
          nextHref={
            dashboard.activityPagination.hasNext
              ? recordHref({ activityPage: dashboard.activityPagination.page + 1 })
              : undefined
          }
          viewAllHref="/dashboard/activity"
        />
      </section>
    </AppShell>
  );
}
