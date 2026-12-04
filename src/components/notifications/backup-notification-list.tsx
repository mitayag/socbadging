import type { BackupNotificationListItem } from "@/modules/backup/services/backup-notification-query-service";
import { RetryBackupNotificationForm } from "./retry-backup-notification-form";

function label(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

export function BackupNotificationList({ items }: { items: BackupNotificationListItem[] }) {
  if (!items.length) return <p className="empty-state">No backup notification alerts found.</p>;
  return (
    <div className="data-table-scroll">
      <table aria-label="Backup Notification Alerts" className="data-table notification-table">
        <thead>
          <tr>
            <th scope="col">Event</th>
            <th scope="col">Recipient</th>
            <th scope="col">Reference</th>
            <th scope="col">Queue</th>
            <th scope="col">Provider</th>
            <th scope="col">Attempts</th>
            <th scope="col">Diagnostic</th>
            <th scope="col">Created</th>
            <th scope="col">SMTP Accepted</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{label(item.eventType)}</td>
              <td>{item.maskedRecipientEmail}</td>
              <td>{item.reference}</td>
              <td>
                <span className={`status ${item.status.toLowerCase()}`}>{label(item.status)}</span>
              </td>
              <td>
                {item.providerStatus ? (
                  <span className={`status ${item.providerStatus.toLowerCase()}`}>
                    {label(item.providerStatus)}
                  </span>
                ) : (
                  "—"
                )}
              </td>
              <td>{item.attemptCount}</td>
              <td>{item.safeDiagnosticCode ?? "—"}</td>
              <td>{formatDate(item.createdAt)}</td>
              <td>{formatDate(item.sentAt)}</td>
              <td>
                {item.canRetry ? <RetryBackupNotificationForm notificationId={item.id} /> : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
