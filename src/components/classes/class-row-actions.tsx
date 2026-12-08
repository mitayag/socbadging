"use client";

import { Archive, Pencil, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRef, type MouseEvent } from "react";

import {
  ClassAcademicPeriodFields,
  type AcademicCalendarOption,
  type AcademicTermOption,
  type AcademicYearOption,
} from "@/components/classes/class-academic-period-fields";
import { CourseCombobox, type CourseComboboxOption } from "@/components/courses/course-combobox";
import { ConfirmDialogButton } from "@/components/ui/confirm-dialog-button";
import { CLASS_DELETION_BLOCKED_MESSAGE } from "@/modules/classes/constants";

type ClassAction = (formData: FormData) => void | Promise<void>;

export type ClassRowActionsProps = {
  classItem: {
    id: string;
    courseId: string | null;
    classCode: string | null;
    courseCode: string;
    title: string;
    section: string;
    term: string;
    academicYear: string;
    academicPeriod: {
      id: string;
      academicYearId: string;
      academicCalendarId: string;
      academicTermId: string;
    } | null;
    description: string | null;
    status: "ACTIVE" | "ARCHIVED";
    issuanceCount: number;
  };
  canManage: boolean;
  periodOptions: {
    years: AcademicYearOption[];
    calendars: AcademicCalendarOption[];
    terms: AcademicTermOption[];
  };
  courseOptions: CourseComboboxOption[];
  actions: {
    edit: ClassAction;
    archive: ClassAction;
    delete: ClassAction;
  };
};

export function ClassRowActions({
  classItem,
  canManage,
  periodOptions,
  courseOptions,
  actions,
}: ClassRowActionsProps) {
  const editDialog = useRef<HTMLDialogElement>(null);
  const title = [classItem.classCode ?? "No class code", classItem.courseCode, classItem.section]
    .filter(Boolean)
    .join(" · ");
  const deleteBlocked = classItem.issuanceCount > 0;

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>, close: () => void) {
    if (event.target === event.currentTarget) close();
  }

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
      {canManage ? (
        <>
          <button
            aria-label={`Edit ${title}`}
            className="icon-button"
            onClick={() => editDialog.current?.showModal()}
            title="Edit class"
            type="button"
          >
            <Pencil aria-hidden="true" size={16} />
          </button>
          <ConfirmDialogButton
            action={actions.archive}
            confirmLabel="Archive Class"
            description="This class will disappear from My Classes. Historical records and issued badges remain preserved, and the class can be restored from Archived Classes."
            fields={{ classId: classItem.id }}
            title={`Archive ${title}?`}
            trigger={<Archive aria-hidden="true" size={16} />}
            triggerClassName="icon-button danger"
            triggerLabel={`Archive ${title}`}
            triggerTitle="Archive class"
          />
          <ConfirmDialogButton
            action={actions.delete}
            confirmLabel="Delete Class"
            description="This class has no badge issuance history. It will be removed from ordinary class listings. Existing student accounts and centralized courses remain preserved."
            disabled={deleteBlocked}
            disabledReason={deleteBlocked ? CLASS_DELETION_BLOCKED_MESSAGE : undefined}
            fields={{ classId: classItem.id }}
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

      <dialog
        aria-labelledby={`edit-class-${classItem.id}`}
        className="faculty-dialog"
        onClick={(event) => closeOnBackdrop(event, () => editDialog.current?.close())}
        ref={editDialog}
      >
        <form action={actions.edit} className="faculty-dialog-form">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">Class Workspace</span>
              <h2 id={`edit-class-${classItem.id}`}>Edit {title}</h2>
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
          <input name="classId" type="hidden" value={classItem.id} />
          <div className="form-grid">
            <label className="field">
              Class Code
              <input
                autoFocus
                defaultValue={classItem.classCode ?? ""}
                maxLength={100}
                name="classCode"
                required
              />
            </label>
            <CourseCombobox
              className="field combobox-field"
              courses={courseOptions}
              defaultValue={classItem.courseId ?? ""}
              disabled={Boolean(classItem.courseId)}
              emptyMessage="Course not found. Contact the Administrator to add it to the Course Catalog."
              helperText={
                classItem.courseId
                  ? "This class is mapped to an authoritative centralized course. Only an administrator can change the association."
                  : "Link this legacy class to its authoritative centralized course so it can participate in badge proposals."
              }
              label="Course Code"
              optional={!classItem.courseId}
              optionalLabel="Unmapped (legacy)"
              syncInputNames={["title"]}
            />
            <label className="field">
              Course Title
              <input
                defaultValue={classItem.title}
                maxLength={191}
                name="title"
                readOnly
                required
              />
            </label>
            <label className="field">
              Section
              <input defaultValue={classItem.section} maxLength={100} name="section" required />
            </label>
            <ClassAcademicPeriodFields
              calendars={periodOptions.calendars}
              defaultValue={
                classItem.academicPeriod
                  ? {
                      academicYearId: classItem.academicPeriod.academicYearId,
                      academicCalendarId: classItem.academicPeriod.academicCalendarId,
                      academicTermId: classItem.academicPeriod.academicTermId,
                    }
                  : null
              }
              existingPeriodId={classItem.academicPeriod?.id ?? null}
              legacyLabel={
                classItem.academicPeriod ? null : `${classItem.term} · ${classItem.academicYear}`
              }
              mode="edit"
              terms={periodOptions.terms}
              years={periodOptions.years}
            />
            <label className="field full">
              Description
              <input
                defaultValue={classItem.description ?? ""}
                maxLength={4000}
                name="description"
              />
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
    </div>
  );
}
