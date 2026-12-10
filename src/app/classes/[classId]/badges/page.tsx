import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { getClassWorkspace } from "@/modules/rosters/services/roster-service";
import { getClassTabs } from "@/components/layout/navigation";
import { listBadges } from "@/modules/badges/services/badge-service";
import {
  listAssignableBadges,
  listClassAssignments,
} from "@/modules/badge-library/services/class-badge-assignment-service";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { RichText } from "@/components/ui/rich-text";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import {
  adoptVersionAction,
  archiveAssignmentAction,
  assignBadgeAction,
  createBadgeAction,
  duplicateBadgeAction,
  editBadgeAction,
  statusBadgeAction,
} from "./actions";
export const dynamic = "force-dynamic";
type BadgeFieldItem = {
  name: string;
  description: string;
  criteria: string;
  expiresAfterDays: number | null;
  metadataJson: unknown;
};
const BadgeFields = ({ item }: { item?: BadgeFieldItem }) => {
  const meta = item?.metadataJson as
    { skills?: string[]; alignment?: { name?: string; url?: string } } | undefined;
  return (
    <>
      <label className="field">
        Name
        <input name="name" defaultValue={item?.name} required />
      </label>
      <RichTextEditor
        defaultValue={item?.description ?? ""}
        label="Description"
        name="description"
      />
      <RichTextEditor defaultValue={item?.criteria ?? ""} label="Criteria" name="criteria" />
      <label className="field">
        Skills, Comma-Separated
        <input
          name="skills"
          defaultValue={Array.isArray(meta?.skills) ? meta.skills.join(", ") : ""}
        />
      </label>
      <label className="field">
        Alignment Name
        <input name="alignmentName" defaultValue={meta?.alignment?.name ?? ""} />
      </label>
      <label className="field">
        Alignment URL
        <input name="alignmentUrl" type="url" defaultValue={meta?.alignment?.url ?? ""} />
      </label>
      <label className="field">
        Expiration Days (Optional)
        <input
          name="expiresAfterDays"
          type="number"
          min="1"
          max="3650"
          defaultValue={item?.expiresAfterDays ?? ""}
        />
      </label>
      <label className="field">
        Badge Artwork {item && "(Optional Replacement)"}
        <input name="image" type="file" accept="image/png,image/jpeg,image/webp" required={!item} />
      </label>
    </>
  );
};
export default async function BadgesPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  if (actor.role === "STUDENT") redirect("/student");
  if (actor.role === "STAFF") redirect("/dashboard");
  const classId = (await params).classId;
  const q = await searchParams;
  const status = q.status === "ACTIVE" || q.status === "ARCHIVED" ? q.status : undefined;
  const [item, badges, assignments, assignable] = await Promise.all([
    getClassWorkspace(actor, classId),
    listBadges(actor, classId, q.q ?? "", status),
    listClassAssignments(actor, classId),
    listAssignableBadges(actor, classId),
  ]);
  const canMutate = actor.role === "FACULTY" && item.status === "ACTIVE" && item.deletedAt === null;
  return (
    <AppShell actor={actor} title={item.courseCode}>
      <section className="workspace-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">
              {item.classCode ?? "No class code"} · {item.courseCode} · {item.section}
            </span>
            <h1>{item.title}</h1>
            <p>Achievement templates and criteria</p>
          </div>
        </div>
        <nav aria-label="Class Navigation" className="class-tabs">
          {getClassTabs(classId, "badges").map((tab) => (
            <Link className={tab.active ? "active" : undefined} href={tab.href} key={tab.href}>
              {tab.label}
            </Link>
          ))}
        </nav>
        {q.notice === "created" && (
          <p className="notice" role="status">
            Badge template created successfully.
          </p>
        )}
        {q.notice === "assigned" && (
          <p className="notice" role="status">
            Approved badge assigned to this class.
          </p>
        )}
        {q.notice === "assignment-archived" && (
          <p className="notice" role="status">
            Badge assignment archived. Historical credentials were preserved.
          </p>
        )}
        {q.notice === "version-adopted" && (
          <p className="notice" role="status">
            Newly approved badge version adopted. Existing credentials were preserved.
          </p>
        )}
        {q.error && (
          <p className="notice error" role="alert">
            {q.error}
          </p>
        )}

        <section className="panel">
          <h2>Shared Badge Assignments</h2>
          <p className="muted">
            Approved badge definitions assigned from the centralized library. Faculty cannot modify
            an approved shared definition; create a new version through the library instead.
          </p>
          {assignments.length ? (
            <div
              aria-label="Shared badge assignments table"
              className="data-table-scroll"
              role="region"
              tabIndex={0}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Badge</th>
                    <th scope="col">Version</th>
                    <th scope="col">Status</th>
                    <th scope="col">Issued</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>{assignment.badgeDefinition.name}</td>
                      <td>v{assignment.badgeDefinitionVersion.version}</td>
                      <td>
                        <span className={`status ${assignment.status.toLowerCase()}`}>
                          {assignment.status}
                        </span>
                      </td>
                      <td>{assignment.badgeTemplate?._count.badgeIssuances ?? 0}</td>
                      <td>
                        {assignment.status === "ACTIVE" && canMutate ? (
                          <div className="inline-actions">
                            {assignment.newerApprovedVersions[0] ? (
                              <ConfirmDialogButton
                                action={adoptVersionAction}
                                confirmLabel={`Adopt v${assignment.newerApprovedVersions[0].version}`}
                                description={`Adopt approved v${assignment.newerApprovedVersions[0].version} for future issuance. Existing credentials remain issued under v${assignment.badgeDefinitionVersion.version} and are never rewritten.`}
                                fields={{
                                  classId,
                                  assignmentId: assignment.id,
                                  versionId: assignment.newerApprovedVersions[0].id,
                                }}
                                title={`Adopt version v${assignment.newerApprovedVersions[0].version} for ${assignment.badgeDefinition.name}?`}
                                triggerLabel={`Adopt v${assignment.newerApprovedVersions[0].version}`}
                              />
                            ) : null}
                            <ConfirmDialogButton
                              action={archiveAssignmentAction}
                              confirmLabel="Archive Assignment"
                              description="Issuance for this badge stops immediately. Existing credentials, signatures and public URLs are preserved."
                              fields={{ classId, assignmentId: assignment.id }}
                              title={`Archive ${assignment.badgeDefinition.name}?`}
                              triggerLabel="Archive"
                            />
                          </div>
                        ) : (
                          <span className="muted">
                            {assignment.status === "ACTIVE" ? "Read-only" : "Archived"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">No shared badges are assigned to this class.</div>
          )}
          {assignable.length && canMutate ? (
            <details>
              <summary className="panel-summary">Assign an Approved Badge</summary>
              <form action={assignBadgeAction} className="form-grid">
                <input name="classId" type="hidden" value={classId} />
                <label className="field full">
                  Approved Badge
                  <select name="versionId" required>
                    {assignable.map((badge) => (
                      <option key={badge.definitionId} value={badge.version?.id}>
                        {badge.recommended ? "Recommended · " : ""}
                        {badge.name} · {badge.course.code} · v{badge.version?.version}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="primary-button form-submit">Assign Badge</button>
              </form>
            </details>
          ) : (
            <p className="muted">No additional approved badges are available for this class.</p>
          )}
        </section>
        {canMutate && (
          <details className="panel">
            <summary className="panel-summary">Create Badge Template</summary>
            <form action={createBadgeAction} className="form-grid">
              <input type="hidden" name="classId" value={classId} />
              <BadgeFields />
              <button className="primary-button form-submit">Create Badge</button>
            </form>
          </details>
        )}
        <form className="filters">
          <input name="q" defaultValue={q.q} placeholder="Search badge templates" />
          <select
            aria-label="Filter badge templates by status"
            name="status"
            defaultValue={status ?? ""}
          >
            <option value="">All Statuses</option>
            <option>ACTIVE</option>
            <option>ARCHIVED</option>
          </select>
          <button className="secondary-button">Filter</button>
        </form>
        <div className="badge-grid">
          {badges.items.map((b) => (
            <article className="badge-card" key={b.id}>
              <Image
                src={`/api/media/${b.imagePath}`}
                alt={`${b.name} badge artwork`}
                width={160}
                height={160}
                unoptimized
              />
              <div>
                <span className={`status ${b.status.toLowerCase()}`}>{b.status}</span>
                <h2>{b.name}</h2>
                <RichText value={b.description} />
                <strong>Criteria</strong>
                <RichText value={b.criteria} />
              </div>
              {canMutate && !b.sharedDefinitionVersionId && (
                <details>
                  <summary>Edit Template</summary>
                  <form action={editBadgeAction} className="form-grid">
                    <input type="hidden" name="classId" value={classId} />
                    <input type="hidden" name="badgeId" value={b.id} />
                    <BadgeFields item={b} />
                    <button className="secondary-button">Save Badge</button>
                  </form>
                  <div className="inline-actions">
                    <form action={duplicateBadgeAction}>
                      <input type="hidden" name="classId" value={classId} />
                      <input type="hidden" name="badgeId" value={b.id} />
                      <button className="secondary-button">Duplicate</button>
                    </form>
                    <form action={statusBadgeAction}>
                      <input type="hidden" name="classId" value={classId} />
                      <input type="hidden" name="badgeId" value={b.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={b.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE"}
                      />
                      <button
                        className={b.status === "ACTIVE" ? "danger-button" : "secondary-button"}
                      >
                        {b.status === "ACTIVE" ? "Archive" : "Reopen"}
                      </button>
                    </form>
                  </div>
                </details>
              )}
              {b.sharedDefinitionVersionId ? (
                <p className="muted">
                  Shared badge from the centralized library. Manage it in the{" "}
                  <Link href="/library">Badge Library</Link>.
                </p>
              ) : null}
            </article>
          ))}
          {!badges.items.length && (
            <div className="empty-state">No badge templates match these filters.</div>
          )}
        </div>
      </section>
    </AppShell>
  );
}
