"use client";

import { useId, useRef, type MouseEvent, type ReactNode } from "react";

export type ConfirmDialogButtonProps = {
  triggerLabel: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  action: (formData: FormData) => void | Promise<void>;
  fields?: Record<string, string>;
  danger?: boolean;
  trigger?: ReactNode;
  triggerClassName?: string;
  triggerTitle?: string;
  disabled?: boolean;
  disabledReason?: string;
};

export function ConfirmDialogButton({
  triggerLabel,
  title,
  description,
  confirmLabel,
  action,
  fields = {},
  danger = true,
  trigger,
  triggerClassName,
  triggerTitle,
  disabled = false,
  disabledReason,
}: ConfirmDialogButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const disabledReasonId = useId();
  const triggerClass = triggerClassName ?? (danger ? "danger-button" : "secondary-button");

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) dialog.current?.close();
  }

  if (disabled) {
    return (
      <>
        <button
          aria-describedby={disabledReason ? disabledReasonId : undefined}
          aria-label={disabledReason ? `${triggerLabel}. ${disabledReason}` : triggerLabel}
          className={triggerClass}
          disabled
          title={disabledReason}
          type="button"
        >
          {trigger ?? triggerLabel}
        </button>
        {disabledReason ? (
          <span className="sr-only" id={disabledReasonId}>
            {disabledReason}
          </span>
        ) : null}
      </>
    );
  }

  return (
    <>
      <button
        aria-label={trigger ? triggerLabel : undefined}
        className={triggerClass}
        onClick={() => dialog.current?.showModal()}
        title={triggerTitle}
        type="button"
      >
        {trigger ?? triggerLabel}
      </button>
      <dialog
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        className="faculty-dialog"
        onClick={closeOnBackdrop}
        ref={dialog}
      >
        <form action={action} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Confirm</span>
              <h2 id={titleId}>{title}</h2>
            </div>
            <button
              aria-label="Close confirmation dialog"
              className="icon-button"
              onClick={() => dialog.current?.close()}
              type="button"
            >
              ×
            </button>
          </div>
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <p className="muted" id={descriptionId}>
            {description}
          </p>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => dialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
            <button className={danger ? "danger-button" : "primary-button"}>{confirmLabel}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
