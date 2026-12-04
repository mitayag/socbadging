"use client";

import { useActionState } from "react";

import {
  retryBackupNotificationFormAction,
  type RetryBackupNotificationState,
} from "@/app/notifications/backup-actions";

const initialState: RetryBackupNotificationState = { ok: null, message: "" };

export function RetryBackupNotificationForm({ notificationId }: { notificationId: string }) {
  const [state, action, pending] = useActionState(retryBackupNotificationFormAction, initialState);
  return (
    <form
      action={action}
      className="notification-retry-form"
      onSubmit={(event) => {
        if (
          !window.confirm(
            "Retry this backup notification? This will create a new delivery attempt and may send another email.",
          )
        )
          event.preventDefault();
      }}
    >
      <input name="notificationId" type="hidden" value={notificationId} />
      <button className="text-button" disabled={pending} type="submit">
        {pending ? "Queuing…" : "Retry Alert"}
      </button>
      {state.ok === true ? <span role="status">{state.message}</span> : null}
      {state.ok === false ? <span role="alert">{state.message}</span> : null}
    </form>
  );
}
