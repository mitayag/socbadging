"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import type {
  DirectIssueActionState,
  DirectIssuanceItem,
} from "@/modules/issuance/services/direct-issuance-service";
import type { DirectIssueOptions } from "@/modules/issuance/services/issuance-query-service";

const pageSize = 8;
const initialState: DirectIssueActionState = { status: "idle", message: "" };

function statusLabel(item: DirectIssuanceItem) {
  if (item.status === "issued") return "Issued";
  if (item.status === "duplicate") return "Already issued";
  if (item.status === "skipped") return "Skipped";
  return "Failed";
}

export function DirectIssueBadgeSection({
  action,
  classId,
  options,
}: {
  action: (
    previousState: DirectIssueActionState,
    formData: FormData,
  ) => Promise<DirectIssueActionState>;
  classId: string;
  options: DirectIssueOptions;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [badgeTemplateId, setBadgeTemplateId] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const badge = options.badgeOptions.find((item) => item.id === badgeTemplateId);

  function badgeStatus(student: DirectIssueOptions["students"][number]) {
    if (!badgeTemplateId) return "Select badge";
    const issuance = student.issuances.find((item) => item.badgeTemplateId === badgeTemplateId);
    if (!issuance) return "Not issued";
    if (issuance.status === "ACTIVE") return "Issued";
    if (issuance.status === "REVOKED") return "Revoked";
    return "Expired";
  }

  function isEligible(student: DirectIssueOptions["students"][number]) {
    return student.enrollmentStatus === "ACTIVE";
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("en-US");
    if (!needle) return options.students;
    return options.students.filter(
      (student) =>
        student.studentNumber.toLocaleLowerCase("en-US").includes(needle) ||
        student.displayName.toLocaleLowerCase("en-US").includes(needle),
    );
  }, [options.students, query]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const eligibleFiltered = filtered.filter(isEligible);
  const eligiblePage = paged.filter(isEligible);
  const allFilteredSelected =
    eligibleFiltered.length > 0 && eligibleFiltered.every((student) => selected.has(student.id));
  const selectedStudents = options.students.filter((student) => selected.has(student.id));

  function resetPage() {
    setPage(1);
  }

  function toggle(studentId: string) {
    setSelectedIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId],
    );
  }

  function selectStudents(students: DirectIssueOptions["students"]) {
    setSelectedIds((current) => [
      ...new Set([...current, ...students.filter(isEligible).map((student) => student.id)]),
    ]);
  }

  function unselectStudents(students: DirectIssueOptions["students"]) {
    const ids = new Set(students.map((student) => student.id));
    setSelectedIds((current) => current.filter((id) => !ids.has(id)));
  }

  const cannotSubmit = !badgeTemplateId || selectedIds.length === 0 || pending;

  return (
    <section aria-labelledby="direct-issue-heading" className="panel direct-issue-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Direct Badge Issuance</span>
          <h2 id="direct-issue-heading">Issue to Multiple Students</h2>
        </div>
        <p>Select one active badge, then choose eligible students from this class.</p>
      </div>
      {options.badgeOptions.length === 0 ? (
        <p className="empty-guidance">
          Create or assign an active badge template before issuing credentials.
        </p>
      ) : null}
      {options.students.length === 0 ? (
        <p className="empty-guidance">Add students to this class before issuing credentials.</p>
      ) : null}

      <form action={formAction} className="direct-issue-form">
        <input name="classId" type="hidden" value={classId} />
        {selectedIds.map((studentId) => (
          <input key={studentId} name="studentIds" type="hidden" value={studentId} />
        ))}
        <div className="direct-issue-controls">
          <label className="field">
            Badge Template
            <select
              disabled={options.badgeOptions.length === 0}
              name="badgeTemplateId"
              onChange={(event) => {
                setBadgeTemplateId(event.target.value);
                setSelectedIds([]);
                resetPage();
              }}
              value={badgeTemplateId}
            >
              <option value="">Select a badge</option>
              {options.badgeOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Search students
            <input
              onChange={(event) => {
                setQuery(event.target.value);
                resetPage();
              }}
              placeholder="Student ID or full name"
              type="search"
              value={query}
            />
          </label>
        </div>

        <div className="direct-issue-selection">
          <div>
            <strong>{selectedIds.length}</strong> selected
            {selectedIds.length ? ` · ${badge?.name ?? "no badge selected"}` : ""}
          </div>
          <div className="inline-actions">
            <button
              className="secondary-button"
              disabled={!eligiblePage.length}
              onClick={() => selectStudents(eligiblePage)}
              type="button"
            >
              Select page ({eligiblePage.length})
            </button>
            <button
              className="secondary-button"
              disabled={!eligibleFiltered.length}
              onClick={() =>
                allFilteredSelected
                  ? unselectStudents(eligibleFiltered)
                  : selectStudents(eligibleFiltered)
              }
              type="button"
            >
              {allFilteredSelected ? "Unselect" : "Select"} all filtered ({eligibleFiltered.length})
            </button>
            <button
              className="secondary-button"
              disabled={!selectedIds.length}
              onClick={() => setSelectedIds([])}
              type="button"
            >
              Clear selection
            </button>
          </div>
        </div>

        <div
          aria-label="Direct issuance student table"
          className="data-table-scroll"
          role="region"
          tabIndex={0}
        >
          <table className="data-table direct-issue-table">
            <thead>
              <tr>
                <th scope="col">Select</th>
                <th scope="col">Student ID</th>
                <th scope="col">Student Name</th>
                <th scope="col">Enrollment Status</th>
                <th scope="col">Badge Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((student) => {
                const eligible = isEligible(student);
                const badgeState = badgeStatus(student);
                return (
                  <tr key={student.id}>
                    <td>
                      <input
                        aria-label={`Select ${student.displayName}`}
                        checked={selected.has(student.id)}
                        disabled={!eligible || !badgeTemplateId}
                        onChange={() => toggle(student.id)}
                        type="checkbox"
                      />
                    </td>
                    <td>{student.studentNumber}</td>
                    <td>{student.displayName}</td>
                    <td>{student.enrollmentStatus === "ACTIVE" ? "Active" : "Removed"}</td>
                    <td>{badgeState}</td>
                  </tr>
                );
              })}
              {!paged.length ? (
                <tr>
                  <td colSpan={5}>No students match this search.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="direct-issue-pagination">
          <button
            className="secondary-button"
            disabled={currentPage <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            type="button"
          >
            Previous
          </button>
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <button
            className="secondary-button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
            type="button"
          >
            Next
          </button>
        </div>

        <div aria-live="polite" className="issuance-confirmation">
          <strong>Review</strong>
          <p>
            {badge && selectedIds.length
              ? `${selectedIds.length} selected student${selectedIds.length === 1 ? "" : "s"} will receive ${badge.name}. Existing issuances are retained and reported as already issued.`
              : "Select a badge and at least one eligible student to review the issuance."}
          </p>
          {selectedStudents.length && selectedStudents.length <= 8 ? (
            <ul>
              {selectedStudents.map((student) => (
                <li key={student.id}>
                  {student.studentNumber} · {student.displayName}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {state.status === "error" ? (
          <p aria-live="polite" className="form-error" role="alert">
            {state.message}
          </p>
        ) : null}
        {state.status === "summary" && state.summary ? (
          <div aria-live="polite" className="direct-issue-summary" role="status">
            <strong>{state.message}</strong>
            <ul className="direct-issue-counts">
              <li>Issued: {state.summary.issued}</li>
              <li>Already issued: {state.summary.duplicates}</li>
              <li>Skipped: {state.summary.skipped}</li>
              <li>Failed: {state.summary.failed}</li>
            </ul>
            {state.summary.items.some((item) => item.status !== "issued") ? (
              <ul className="direct-issue-results">
                {state.summary.items
                  .filter((item) => item.status !== "issued")
                  .map((item) => (
                    <li key={item.studentId}>
                      {item.studentNumber} · {item.displayName} — {statusLabel(item)}:{" "}
                      {item.message}
                    </li>
                  ))}
              </ul>
            ) : null}
            {state.summary.items.some((item) => item.issuanceId) ? (
              <p className="muted">
                Open issued credentials from the <Link href="/issued">Issued Badges</Link> list.
              </p>
            ) : null}
          </div>
        ) : null}

        <button className="primary-button form-submit" disabled={cannotSubmit} type="submit">
          {pending
            ? "Issuing badges…"
            : `Issue ${selectedIds.length || ""} Badge${selectedIds.length === 1 ? "" : "s"}`}
        </button>
      </form>
    </section>
  );
}
