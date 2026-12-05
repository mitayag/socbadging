"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { RosterRowActions } from "@/components/rosters/roster-row-actions";
import { RecordPagination } from "@/components/ui/record-pagination";
import type { StudentPortalStatusResult } from "@/modules/student/services/student-portal-status";

type RosterAction = (formData: FormData) => void | Promise<void>;

export type RosterTableRow = {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  enrollmentStatus: "ACTIVE" | "REMOVED";
  portal: StudentPortalStatusResult;
};

export type RosterPortalSummary = {
  total: number;
  statuses: Array<{
    status: string;
    label: string;
    tone: string;
    count: number;
  }>;
};

type Intent = "remove" | "resend-welcome";

function storageKey(classId: string) {
  return `roster-selection:${classId}`;
}

export function RosterTable({
  classId,
  rows,
  pagination,
  previousHref,
  nextHref,
  canManage,
  query,
  summary,
  portalSummary,
  actions,
  bulkAction,
}: {
  classId: string;
  rows: RosterTableRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
  previousHref?: string;
  nextHref?: string;
  canManage: boolean;
  query: Record<string, string>;
  summary?: {
    removed: number;
    restored: number;
    resent: number;
    skipped: number;
    failed: number;
  } | null;
  portalSummary?: RosterPortalSummary;
  actions: {
    edit: RosterAction;
    status: RosterAction;
    resetPassword: RosterAction;
    sendResetLink: RosterAction;
    resendWelcome?: RosterAction;
  };
  bulkAction: RosterAction;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const key = storageKey(classId);

  const hydrated = useRef(false);

  useEffect(() => {
    let ids: string[] = [];
    try {
      const raw = window.sessionStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      ids = Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
    } catch {
      ids = [];
    }
    queueMicrotask(() => {
      setSelected(new Set(ids));
      setSelectAllMatching(false);
      hydrated.current = true;
    });
  }, [key]);

  useEffect(() => {
    if (!hydrated.current) return;
    try {
      window.sessionStorage.setItem(key, JSON.stringify([...selected]));
    } catch {
      // storage may be unavailable
    }
  }, [key, selected]);

  const activeRows = useMemo(() => rows.filter((row) => row.enrollmentStatus === "ACTIVE"), [rows]);
  const selectedRows = useMemo(() => rows.filter((row) => selected.has(row.id)), [rows, selected]);
  const allOnPageSelected =
    activeRows.length > 0 && activeRows.every((row) => selected.has(row.id));
  const selectedCount = selectAllMatching ? pagination.total : selected.size;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSelectAllMatching(false);
  }

  function togglePage() {
    setSelected((current) => {
      const next = new Set(current);
      if (allOnPageSelected) activeRows.forEach((row) => next.delete(row.id));
      else activeRows.forEach((row) => next.add(row.id));
      return next;
    });
    setSelectAllMatching(false);
  }

  function clearSelection() {
    setSelected(new Set());
    setSelectAllMatching(false);
  }

  function openConfirm(next: Intent) {
    if (!selectAllMatching && selected.size === 0) return;
    setIntent(next);
    dialog.current?.showModal();
  }

  function closeDialog() {
    dialog.current?.close();
    setIntent(null);
  }

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) closeDialog();
  }

  const removing = intent === "remove";
  const dialogTitle = removing
    ? selectAllMatching
      ? `Remove all ${pagination.total} matching students from this class?`
      : `Remove ${selected.size} selected student${selected.size === 1 ? "" : "s"} from this class?`
    : selectAllMatching
      ? `Resend welcome email to all ${pagination.total} matching students?`
      : `Resend welcome email to ${selected.size} selected student${selected.size === 1 ? "" : "s"}?`;
  const preview = selectedRows.slice(0, 20);

  return (
    <section aria-label="Class roster" id="class-roster">
      <div className="roster-bulk-toolbar" role="region" aria-label="Bulk enrollment actions">
        <div className="roster-selection-summary">
          <strong>{selectedCount}</strong>{" "}
          {selectAllMatching ? "matching students selected" : "selected"}
          {selectAllMatching ? (
            <span className="muted"> · applies to all filtered pages</span>
          ) : null}
        </div>
        {selectedCount > 0 ? (
          <div className="inline-actions">
            {!selectAllMatching ? (
              <button
                className="text-button"
                onClick={() => {
                  setSelected(new Set());
                  setSelectAllMatching(true);
                }}
                type="button"
              >
                Select all {pagination.total} matching
              </button>
            ) : null}
            <button className="text-button" onClick={clearSelection} type="button">
              Clear selection
            </button>
            <button className="danger-button" onClick={() => openConfirm("remove")} type="button">
              Remove Selected
            </button>
            <button
              className="secondary-button"
              onClick={() => openConfirm("resend-welcome")}
              type="button"
            >
              Resend Welcome Email
            </button>
          </div>
        ) : (
          <span className="muted">
            Select students to remove them from this class or resend their welcome email.
          </span>
        )}
      </div>

      {summary ? (
        <p className="notice" role="status">
          {summary.removed
            ? `${summary.removed} student${summary.removed === 1 ? "" : "s"} removed. `
            : ""}
          {summary.resent
            ? `${summary.resent} welcome email${summary.resent === 1 ? "" : "s"} queued. `
            : ""}
          {summary.restored
            ? `${summary.restored} enrollment${summary.restored === 1 ? "" : "s"} reactivated. `
            : ""}
          {summary.skipped ? `${summary.skipped} skipped (already in that state). ` : ""}
          {summary.failed ? `${summary.failed} failed.` : ""}
        </p>
      ) : null}

      {portalSummary && portalSummary.total > 0 ? (
        <div aria-label="Portal status summary" className="roster-portal-summary" role="group">
          <span className="muted">Portal status · {portalSummary.total} active students</span>
          {portalSummary.statuses
            .filter((item) => item.count > 0)
            .map((item) => (
              <span className={`status ${item.tone}`} key={item.status}>
                {item.label} <strong>{item.count}</strong>
              </span>
            ))}
        </div>
      ) : null}

      {rows.length ? (
        <div
          aria-label="Class roster table"
          className="data-table-scroll"
          role="region"
          tabIndex={0}
        >
          <table className="data-table roster-table">
            <caption className="sr-only">Class roster</caption>
            <thead>
              <tr>
                {canManage ? (
                  <th className="roster-select-cell" scope="col">
                    <input
                      aria-label="Select all active students on this page"
                      checked={allOnPageSelected}
                      disabled={!activeRows.length || selectAllMatching}
                      onChange={togglePage}
                      type="checkbox"
                    />
                  </th>
                ) : null}
                <th scope="col">Student Number</th>
                <th scope="col">Full Name</th>
                <th scope="col">Email</th>
                <th scope="col">Portal Status</th>
                <th className="faculty-actions-cell" scope="col">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const checked = selectAllMatching || selected.has(row.id);
                return (
                  <tr key={row.id}>
                    {canManage ? (
                      <td className="roster-select-cell">
                        <input
                          aria-label={`Select ${row.firstName} ${row.lastName}`}
                          checked={checked}
                          disabled={row.enrollmentStatus !== "ACTIVE" || selectAllMatching}
                          onChange={() => toggle(row.id)}
                          type="checkbox"
                        />
                      </td>
                    ) : null}
                    <td>{row.studentNumber}</td>
                    <td>
                      <span className="faculty-name">
                        {row.lastName}, {row.firstName}
                      </span>
                    </td>
                    <td>
                      <span className="faculty-email">{row.email}</span>
                    </td>
                    <td>
                      <span className={`status ${row.portal.tone}`} title={row.portal.description}>
                        {row.portal.label}
                      </span>
                    </td>
                    <td className="faculty-actions-cell">
                      <RosterRowActions
                        actions={actions}
                        canManage={canManage}
                        portal={row.portal}
                        classId={classId}
                        enrollmentStatus={row.enrollmentStatus}
                        query={query}
                        student={{
                          id: row.id,
                          studentNumber: row.studentNumber,
                          firstName: row.firstName,
                          lastName: row.lastName,
                          email: row.email,
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">No students match these filters.</div>
      )}
      <RecordPagination
        key={`${pagination.page}-${pagination.pageSize}`}
        label="Class roster pages"
        nextHref={nextHref}
        pagination={pagination}
        previousHref={previousHref}
        recordLabel="student"
      />

      <dialog
        aria-labelledby="roster-bulk-dialog-title"
        className="faculty-dialog"
        onClick={closeOnBackdrop}
        onClose={() => setIntent(null)}
        ref={dialog}
      >
        <form action={bulkAction} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Confirm bulk action</span>
              <h2 id="roster-bulk-dialog-title">{dialogTitle}</h2>
            </div>
            <button
              aria-label="Close confirmation dialog"
              className="icon-button"
              onClick={closeDialog}
              type="button"
            >
              ×
            </button>
          </div>
          <input name="classId" type="hidden" value={classId} />
          <input name="intent" type="hidden" value={intent ?? "remove"} />
          <input name="scope" type="hidden" value={selectAllMatching ? "all" : "selected"} />
          <input name="q" type="hidden" value={query.q ?? ""} />
          <input name="portalStatus" type="hidden" value={query.portalStatus ?? ""} />
          {!selectAllMatching
            ? [...selected].map((id) => (
                <input key={id} name="studentIds" type="hidden" value={id} />
              ))
            : null}
          <p className="muted">
            Class: <strong>{query.courseLabel ?? classId}</strong>
            {query.section ? ` · Section ${query.section}` : ""}
          </p>
          <p className="muted">
            {removing
              ? "Removal applies only to this class. The student account, other class enrollments, previously issued badges, credential signatures and verification links are preserved. An email notice is queued for each removed student."
              : "A durable welcome email is queued for each active enrollment. Students who never activated receive a fresh single-use activation link. Students who have signed in before keep their existing password and receive portal instructions instead."}
          </p>
          {!selectAllMatching && preview.length ? (
            <ul className="roster-selected-list">
              {preview.map((row) => (
                <li key={row.id}>
                  {row.lastName}, {row.firstName} · {row.studentNumber}
                </li>
              ))}
              {selectedRows.length > preview.length ? (
                <li>…and {selectedRows.length - preview.length} more</li>
              ) : null}
            </ul>
          ) : null}
          <p>
            <strong>{selectedCount}</strong> student{selectedCount === 1 ? "" : "s"} affected.
          </p>
          <div className="dialog-actions">
            <button className="secondary-button" onClick={closeDialog} type="button">
              Cancel
            </button>
            <button className={removing ? "danger-button" : "primary-button"}>
              {removing ? "Confirm Removal" : "Queue Welcome Emails"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
