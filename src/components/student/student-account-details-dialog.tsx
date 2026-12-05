"use client";

import { Info, X } from "lucide-react";
import { useRef, type MouseEvent } from "react";

import {
  studentLifecycleLabel,
  type StudentPortalStatusResult,
} from "@/modules/student/services/student-portal-status";

function formatDate(value: Date | null) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila",
  }).format(value);
}

export function StudentAccountDetailsDialog({
  details,
}: {
  details: {
    fullName: string;
    studentNumber: string;
    recordEmail: string;
    portal: StudentPortalStatusResult;
  };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { portal } = details;

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) dialog.current?.close();
  }

  return (
    <>
      <button
        aria-label={`View account details for ${details.fullName}`}
        className="icon-button"
        onClick={() => dialog.current?.showModal()}
        title="View portal account details"
        type="button"
      >
        <Info aria-hidden="true" size={16} />
      </button>

      <dialog
        aria-labelledby={`account-details-${details.studentNumber}`}
        className="faculty-dialog"
        onClick={closeOnBackdrop}
        ref={dialog}
      >
        <div className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Portal Account</span>
              <h2 id={`account-details-${details.studentNumber}`}>{details.fullName}</h2>
            </div>
            <button
              aria-label="Close account details dialog"
              className="icon-button"
              onClick={() => dialog.current?.close()}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>

          <dl className="account-details">
            <div>
              <dt>Student number</dt>
              <dd>{details.studentNumber}</dd>
            </div>
            <div>
              <dt>Registered login username</dt>
              <dd>{portal.loginUsername ?? "No account"}</dd>
            </div>
            <div>
              <dt>Student record email</dt>
              <dd>{details.recordEmail}</dd>
            </div>
            <div>
              <dt>Portal status</dt>
              <dd>
                <span className={`status ${portal.tone}`}>{portal.label}</span>
                <small className="muted">{portal.description}</small>
              </dd>
            </div>
            <div>
              <dt>Activation status</dt>
              <dd>{studentLifecycleLabel(portal.lifecycle)}</dd>
            </div>
            <div>
              <dt>Account created</dt>
              <dd>{formatDate(portal.accountCreatedAt)}</dd>
            </div>
            <div>
              <dt>Account activated</dt>
              <dd>{formatDate(portal.activatedAt)}</dd>
            </div>
            <div>
              <dt>Activation link expires</dt>
              <dd>{formatDate(portal.activationExpiresAt)}</dd>
            </div>
            <div>
              <dt>Last successful login</dt>
              <dd>{formatDate(portal.lastLoginAt)}</dd>
            </div>
          </dl>

          {portal.resetBlockedReason ? <p className="muted">{portal.resetBlockedReason}</p> : null}
          <p className="muted">
            Temporary sign-in rate limits are separate from administrative account disablement and
            are not shown here.
          </p>

          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => dialog.current?.close()}
              type="button"
            >
              Close
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
