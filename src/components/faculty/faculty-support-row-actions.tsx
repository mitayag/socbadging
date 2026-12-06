"use client";

import { Ban, Info, KeyRound, Send, UserCheck, X } from "lucide-react";
import { useRef, type MouseEvent } from "react";

import { formatInstitutionalDate } from "@/lib/format-institutional-date";

type SupportAction = (formData: FormData) => void | Promise<void>;
type FacultyStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";
type LoginStatus = "CONFIRMED_NEVER" | "PREVIOUSLY_LOGGED_IN" | "UNKNOWN";

export type FacultySupportRow = {
  id: string;
  name: string;
  email: string;
  status: FacultyStatus;
  employeeId: string | null;
  title: string | null;
  departmentName: string | null;
  rolesVisible: boolean;
  roles: string[];
  firstLoginAt: Date | null;
  lastLoginAt: Date | null;
  loginStatus: LoginStatus;
  createdAt: Date;
  activationExpiresAt: Date | null;
  actions: {
    canResetPassword: boolean;
    canResendActivation: boolean;
    canSuspend: boolean;
    canReactivate: boolean;
    canViewHistory: boolean;
  };
};

function activationLabel(faculty: FacultySupportRow) {
  if (faculty.loginStatus === "PREVIOUSLY_LOGGED_IN") return "Activated";
  if (faculty.activationExpiresAt) return "Pending Activation";
  return faculty.loginStatus === "UNKNOWN" ? "Unknown" : "Not Activated";
}

function QueryFields({ query }: { query: Record<string, string> }) {
  return (
    <>
      {Object.entries(query).map(([key, value]) =>
        value ? <input key={key} name={key} type="hidden" value={value} /> : null,
      )}
    </>
  );
}

export function FacultySupportRowActions({
  faculty,
  query,
  actions,
}: {
  faculty: FacultySupportRow;
  query: Record<string, string>;
  actions: {
    resetPassword: SupportAction;
    resendActivation: SupportAction;
    suspend: SupportAction;
    reactivate: SupportAction;
  };
}) {
  const detailsDialog = useRef<HTMLDialogElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const resendDialog = useRef<HTMLDialogElement>(null);
  const suspendDialog = useRef<HTMLDialogElement>(null);
  const reactivateDialog = useRef<HTMLDialogElement>(null);
  const hasActions =
    faculty.actions.canResetPassword ||
    faculty.actions.canResendActivation ||
    faculty.actions.canSuspend ||
    faculty.actions.canReactivate;

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>, close: () => void) {
    if (event.target === event.currentTarget) close();
  }

  return (
    <div className="faculty-actions">
      <button
        aria-label={`View account details for ${faculty.name}`}
        className="icon-button"
        onClick={() => detailsDialog.current?.showModal()}
        title="View account details"
        type="button"
      >
        <Info aria-hidden="true" size={16} />
      </button>

      {faculty.actions.canResetPassword ? (
        <button
          aria-label={`Reset password for ${faculty.name}`}
          className="icon-button"
          onClick={() => resetDialog.current?.showModal()}
          title="Reset faculty password"
          type="button"
        >
          <KeyRound aria-hidden="true" size={16} />
        </button>
      ) : null}

      {faculty.actions.canResendActivation ? (
        <button
          aria-label={`Resend activation instructions to ${faculty.name}`}
          className="icon-button"
          onClick={() => resendDialog.current?.showModal()}
          title="Resend activation instructions"
          type="button"
        >
          <Send aria-hidden="true" size={16} />
        </button>
      ) : null}

      {faculty.actions.canSuspend && faculty.status !== "SUSPENDED" ? (
        <button
          aria-label={`Suspend ${faculty.name}`}
          className="icon-button danger"
          onClick={() => suspendDialog.current?.showModal()}
          title="Suspend faculty account"
          type="button"
        >
          <Ban aria-hidden="true" size={16} />
        </button>
      ) : null}

      {faculty.actions.canReactivate && faculty.status === "SUSPENDED" ? (
        <button
          aria-label={`Reactivate ${faculty.name}`}
          className="icon-button"
          onClick={() => reactivateDialog.current?.showModal()}
          title="Reactivate faculty account"
          type="button"
        >
          <UserCheck aria-hidden="true" size={16} />
        </button>
      ) : null}

      {!hasActions ? <span className="muted">Details only</span> : null}

      <dialog
        aria-labelledby={`support-details-${faculty.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => detailsDialog.current?.close())}
        ref={detailsDialog}
      >
        <div className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Faculty Account</span>
              <h2 id={`support-details-${faculty.id}`}>{faculty.name}</h2>
            </div>
            <button
              aria-label="Close account details dialog"
              className="icon-button"
              onClick={() => detailsDialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <dl className="account-details">
            <div>
              <dt>Institutional email</dt>
              <dd>{faculty.email}</dd>
            </div>
            <div>
              <dt>Employee ID</dt>
              <dd>{faculty.employeeId ?? "—"}</dd>
            </div>
            <div>
              <dt>Department</dt>
              <dd>{faculty.departmentName ?? "—"}</dd>
            </div>
            <div>
              <dt>Title</dt>
              <dd>{faculty.title ?? "—"}</dd>
            </div>
            <div>
              <dt>Assigned roles</dt>
              <dd>
                {faculty.rolesVisible
                  ? faculty.roles.length
                    ? faculty.roles.join(", ")
                    : "Standard Faculty"
                  : "Not disclosed"}
              </dd>
            </div>
            <div>
              <dt>Account status</dt>
              <dd>
                <span className={`status ${faculty.status.toLowerCase()}`}>{faculty.status}</span>
              </dd>
            </div>
            <div>
              <dt>Activation</dt>
              <dd>{activationLabel(faculty)}</dd>
            </div>
            <div>
              <dt>Activation link expires</dt>
              <dd>{formatInstitutionalDate(faculty.activationExpiresAt)}</dd>
            </div>
            <div>
              <dt>Account created</dt>
              <dd>{formatInstitutionalDate(faculty.createdAt)}</dd>
            </div>
            <div>
              <dt>First successful login</dt>
              <dd>{formatInstitutionalDate(faculty.firstLoginAt)}</dd>
            </div>
            <div>
              <dt>Last successful login</dt>
              <dd>{formatInstitutionalDate(faculty.lastLoginAt)}</dd>
            </div>
          </dl>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => detailsDialog.current?.close()}
              type="button"
            >
              Close
            </button>
          </div>
        </div>
      </dialog>

      <dialog
        aria-labelledby={`support-reset-${faculty.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => resetDialog.current?.close())}
        ref={resetDialog}
      >
        <form action={actions.resetPassword} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Account Security</span>
              <h2 id={`support-reset-${faculty.id}`}>Reset password for {faculty.name}</h2>
            </div>
            <button
              aria-label="Close reset password dialog"
              className="icon-button"
              onClick={() => resetDialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <input name="userId" type="hidden" value={faculty.id} />
          <QueryFields query={query} />
          <dl className="account-details">
            <div>
              <dt>Faculty name</dt>
              <dd>{faculty.name}</dd>
            </div>
            <div>
              <dt>Registered institutional email</dt>
              <dd>{faculty.email}</dd>
            </div>
          </dl>
          <p className="muted">
            The system will generate a secure temporary password and send it to the faculty
            member&apos;s registered institutional email address. Existing sessions will be
            terminated, and the faculty member must replace the temporary password before accessing
            the system. This action is audited.
          </p>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => resetDialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className="primary-button">Reset Access and Send Email</button>
          </div>
        </form>
      </dialog>

      <dialog
        aria-labelledby={`support-resend-${faculty.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => resendDialog.current?.close())}
        ref={resendDialog}
      >
        <form action={actions.resendActivation} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Activation</span>
              <h2 id={`support-resend-${faculty.id}`}>Resend activation to {faculty.name}?</h2>
            </div>
            <button
              aria-label="Close resend activation dialog"
              className="icon-button"
              onClick={() => resendDialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <input name="userId" type="hidden" value={faculty.id} />
          <QueryFields query={query} />
          <p className="muted">
            A durable activation message is queued through the existing faculty notification
            service. Only active, never-activated accounts can be invited.
          </p>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => resendDialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className="primary-button">Queue Activation Email</button>
          </div>
        </form>
      </dialog>

      <dialog
        aria-labelledby={`support-suspend-${faculty.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => suspendDialog.current?.close())}
        ref={suspendDialog}
      >
        <form action={actions.suspend} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Account Access</span>
              <h2 id={`support-suspend-${faculty.id}`}>Suspend {faculty.name}?</h2>
            </div>
            <button
              aria-label="Close suspension dialog"
              className="icon-button"
              onClick={() => suspendDialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <input name="userId" type="hidden" value={faculty.id} />
          <QueryFields query={query} />
          <p className="muted">
            The faculty member is signed out and blocked from access until reactivated. Classes,
            badges, issued credentials and audit history are preserved.
          </p>
          <label className="field full">
            Administrative Reason
            <textarea minLength={5} name="reason" required rows={3} />
          </label>
          <label className="field full">
            Internal Remarks (optional)
            <textarea name="remarks" rows={2} />
          </label>
          <label className="field">
            Suspension Expiration (optional)
            <input name="expiresAt" type="datetime-local" />
          </label>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => suspendDialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className="danger-button">Suspend Account</button>
          </div>
        </form>
      </dialog>

      <dialog
        aria-labelledby={`support-reactivate-${faculty.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => reactivateDialog.current?.close())}
        ref={reactivateDialog}
      >
        <form action={actions.reactivate} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Account Access</span>
              <h2 id={`support-reactivate-${faculty.id}`}>Reactivate {faculty.name}?</h2>
            </div>
            <button
              aria-label="Close reactivation dialog"
              className="icon-button"
              onClick={() => reactivateDialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
          <input name="userId" type="hidden" value={faculty.id} />
          <QueryFields query={query} />
          <p className="muted">
            A new authenticated session will be required. Administrator-imposed suspensions still
            require Administrator reactivation.
          </p>
          <label className="field full">
            Reactivation Reason
            <textarea minLength={5} name="reason" required rows={3} />
          </label>
          <label className="field full">
            Internal Remarks (optional)
            <textarea name="remarks" rows={2} />
          </label>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => reactivateDialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className="primary-button">Reactivate Account</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
