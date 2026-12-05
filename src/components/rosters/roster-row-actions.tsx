"use client";

import { Mail, Pencil, UserMinus, UserPlus, X } from "lucide-react";

import { StudentAccountDetailsDialog } from "@/components/student/student-account-details-dialog";
import { StudentPasswordResetDialog } from "@/components/student/student-password-reset-dialog";
import type { StudentPortalStatusResult } from "@/modules/student/services/student-portal-status";
import { useRef, useState, type MouseEvent } from "react";

type RosterAction = (formData: FormData) => void | Promise<void>;

export function RosterRowActions({
  classId,
  student,
  enrollmentStatus,
  canManage,
  portal,
  query,
  actions,
}: {
  classId: string;
  student: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  enrollmentStatus: "ACTIVE" | "REMOVED";
  canManage: boolean;
  portal: StudentPortalStatusResult;
  query: Record<string, string>;
  actions: {
    edit: RosterAction;
    status: RosterAction;
    resetPassword: RosterAction;
    sendResetLink: RosterAction;
    resendWelcome?: RosterAction;
  };
}) {
  const editDialog = useRef<HTMLDialogElement>(null);
  const statusDialog = useRef<HTMLDialogElement>(null);
  const resendDialog = useRef<HTMLDialogElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const statusTrigger = useRef<HTMLButtonElement>(null);
  const resendTrigger = useRef<HTMLButtonElement>(null);
  const [nextStatus, setNextStatus] = useState<"ACTIVE" | "REMOVED" | null>(null);
  const removing = nextStatus === "REMOVED";
  const currentRemoving = enrollmentStatus === "ACTIVE";
  const actionLabel = currentRemoving ? "Remove" : "Restore";
  const name = `${student.firstName} ${student.lastName}`;
  const title = `${student.studentNumber} · ${name}`;
  const details = {
    fullName: name,
    studentNumber: student.studentNumber,
    recordEmail: student.email,
    portal,
  };

  function closeStatus() {
    statusDialog.current?.close();
    setNextStatus(null);
  }

  function openStatus() {
    setNextStatus(enrollmentStatus === "ACTIVE" ? "REMOVED" : "ACTIVE");
    statusDialog.current?.showModal();
  }

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>, close: () => void) {
    if (event.target === event.currentTarget) close();
  }

  if (!canManage) {
    return (
      <div className="faculty-actions">
        <StudentAccountDetailsDialog details={details} />
        <span className="muted">Read-only</span>
      </div>
    );
  }

  return (
    <div className="faculty-actions">
      <button
        aria-label={`Edit ${title}`}
        className="icon-button"
        onClick={() => editDialog.current?.showModal()}
        ref={editTrigger}
        title="Edit roster student"
        type="button"
      >
        <Pencil aria-hidden="true" size={16} />
      </button>
      <button
        aria-label={`${actionLabel} ${title}`}
        className={`icon-button ${currentRemoving ? "danger" : ""}`}
        onClick={openStatus}
        ref={statusTrigger}
        title={currentRemoving ? "Remove from class" : "Restore enrollment"}
        type="button"
      >
        {currentRemoving ? (
          <UserMinus aria-hidden="true" size={16} />
        ) : (
          <UserPlus aria-hidden="true" size={16} />
        )}
      </button>

      {actions.resendWelcome && enrollmentStatus === "ACTIVE" ? (
        <button
          aria-label={`Resend welcome email to ${title}`}
          className="icon-button"
          onClick={() => resendDialog.current?.showModal()}
          ref={resendTrigger}
          title="Resend welcome email"
          type="button"
        >
          <Mail aria-hidden="true" size={16} />
        </button>
      ) : null}

      {actions.resendWelcome ? (
        <dialog
          aria-labelledby={`resend-welcome-${student.id}`}
          className="faculty-dialog"
          onClick={(event) => closeOnBackdrop(event, () => resendDialog.current?.close())}
          onClose={() => resendTrigger.current?.focus()}
          ref={resendDialog}
        >
          <form action={actions.resendWelcome} className="faculty-dialog-form">
            <div className="dialog-heading">
              <div>
                <span className="eyebrow">Welcome Email</span>
                <h2 id={`resend-welcome-${student.id}`}>Resend welcome to {title}?</h2>
              </div>
              <button
                aria-label="Close welcome email dialog"
                className="icon-button"
                onClick={() => resendDialog.current?.close()}
                type="button"
              >
                <X aria-hidden="true" size={16} />
              </button>
            </div>
            <input name="classId" type="hidden" value={classId} />
            <input name="studentId" type="hidden" value={student.id} />
            <p className="muted">
              A fresh welcome email is queued for this class only. Students who never activated
              receive a new single-use activation link; students who already signed in keep their
              existing password and receive Student Portal instructions.
            </p>
            <div className="dialog-actions">
              <button
                className="secondary-button"
                onClick={() => resendDialog.current?.close()}
                type="button"
              >
                Cancel
              </button>
              <button className="primary-button">Queue Welcome Email</button>
            </div>
          </form>
        </dialog>
      ) : null}

      <StudentAccountDetailsDialog details={details} />

      <StudentPasswordResetDialog
        actions={{ direct: actions.resetPassword, email: actions.sendResetLink }}
        canReset={portal.canResetPassword}
        classId={classId}
        disabledReason={portal.resetBlockedReason}
        email={student.email}
        query={query}
        studentId={student.id}
        studentName={name}
      />

      <dialog
        aria-labelledby={`edit-roster-${student.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => editDialog.current?.close())}
        onClose={() => editTrigger.current?.focus()}
        ref={editDialog}
      >
        <form action={actions.edit} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Roster Student</span>
              <h2 id={`edit-roster-${student.id}`}>Edit {title}</h2>
            </div>
            <button
              aria-label="Close edit dialog"
              className="icon-button"
              onClick={() => editDialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <input name="classId" type="hidden" value={classId} />
          <input name="studentId" type="hidden" value={student.id} />
          <div className="form-grid">
            <label className="field">
              Student Number
              <input
                autoFocus
                defaultValue={student.studentNumber}
                maxLength={100}
                name="studentNumber"
                required
              />
            </label>
            <label className="field">
              Email
              <input defaultValue={student.email} name="email" required type="email" />
            </label>
            <label className="field">
              First Name
              <input defaultValue={student.firstName} maxLength={191} name="firstName" required />
            </label>
            <label className="field">
              Last Name
              <input defaultValue={student.lastName} maxLength={191} name="lastName" required />
            </label>
          </div>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => editDialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className="primary-button">Save Changes</button>
          </div>
        </form>
      </dialog>

      <dialog
        aria-labelledby={`status-roster-${student.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, closeStatus)}
        onClose={() => {
          setNextStatus(null);
          statusTrigger.current?.focus();
        }}
        ref={statusDialog}
      >
        <form action={actions.status} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Enrollment Status</span>
              <h2 id={`status-roster-${student.id}`}>
                {removing ? "Remove" : "Restore"} {title}?
              </h2>
            </div>
            <button
              aria-label="Close status dialog"
              className="icon-button"
              onClick={closeStatus}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <input name="classId" type="hidden" value={classId} />
          <input name="studentId" type="hidden" value={student.id} />
          <input name="status" type="hidden" value={nextStatus ?? ""} />
          <p className="muted">
            {removing
              ? "The student remains in the system and their historical credentials are preserved."
              : "Restoring enrollment makes the student active in this class again."}
          </p>
          <div className="dialog-actions">
            <button className="secondary-button" onClick={closeStatus} type="button">
              Cancel
            </button>
            <button className={removing ? "danger-button" : "primary-button"}>
              {removing ? "Remove from Class" : "Restore Enrollment"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
