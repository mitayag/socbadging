"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";

import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { CLASS_DELETION_BLOCKED_MESSAGE } from "@/modules/classes/constants";

type ClassAction = (formData: FormData) => void | Promise<void>;

export type ArchivedClassRowActionsProps = {
  classItem: {
    id: string;
    classCode: string | null;
    courseCode: string;
    title: string;
    section: string;
    issuanceCount: number;
  };
  canManage: boolean;
  actions: {
    restore: ClassAction;
    delete: ClassAction;
  };
};

export function ArchivedClassRowActions({
  classItem,
  canManage,
  actions,
}: ArchivedClassRowActionsProps) {
  const title = [classItem.classCode ?? "No class code", classItem.courseCode, classItem.section]
    .filter(Boolean)
    .join(" · ");
  const deleteBlocked = classItem.issuanceCount > 0;

  return (
    <div className="faculty-actions">
      <Link
        aria-label={`Roster for ${title}`}
        className="text-button"
        href={`/classes/${encodeURIComponent(classItem.id)}/students`}
      >
        Roster
      </Link>
      <Link
        aria-label={`Badges for ${title}`}
        className="text-button"
        href={`/classes/${encodeURIComponent(classItem.id)}/badges`}
      >
        Badges
      </Link>
      <Link
        aria-label={`Issued credentials for ${title}`}
        className="text-button"
        href={`/classes/${encodeURIComponent(classItem.id)}/issued`}
      >
        Credentials
      </Link>
      {canManage ? (
        <>
          <ConfirmDialogButton
            action={actions.restore}
            confirmLabel="Restore Class"
            danger={false}
            description="This class will return to My Classes. Historical records and issued badges remain preserved."
            fields={{ classId: classItem.id }}
            title={`Restore ${title}?`}
            trigger={<RotateCcw aria-hidden="true" size={16} />}
            triggerClassName="icon-button"
            triggerLabel={`Restore ${title}`}
            triggerTitle="Restore class"
          />
          <ConfirmDialogButton
            action={actions.delete}
            confirmLabel="Delete Class"
            description="This class has no badge issuance history. It will be removed from ordinary class listings. Existing student accounts and centralized courses remain preserved."
            disabled={deleteBlocked}
            disabledReason={deleteBlocked ? CLASS_DELETION_BLOCKED_MESSAGE : undefined}
            fields={{ classId: classItem.id, returnTo: "archived" }}
            title={`Delete ${title}?`}
            trigger={<Trash2 aria-hidden="true" size={16} />}
            triggerClassName="icon-button danger"
            triggerLabel={`Delete ${title}`}
            triggerTitle="Delete class"
          />
        </>
      ) : (
        <span className="muted">Read-only</span>
      )}
    </div>
  );
}
