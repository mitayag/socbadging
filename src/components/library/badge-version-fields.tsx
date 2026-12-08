import type { BadgeDefinitionVersion } from "@prisma/client";

import { CourseCombobox } from "@/components/courses/course-combobox";
import { RichTextEditor } from "@/components/ui/rich-text-editor";

export function BadgeVersionFields({
  courses,
  item,
  requireImage,
}: {
  courses: Array<{ id: string; code: string; title: string }>;
  item?: Pick<
    BadgeDefinitionVersion,
    | "name"
    | "description"
    | "competencies"
    | "assessmentCriteria"
    | "gradingPeriod"
    | "issuingInstitution"
    | "validityDays"
    | "metadataJson"
  > & { courseId: string };
  requireImage: boolean;
}) {
  const skills =
    item?.metadataJson &&
    typeof item.metadataJson === "object" &&
    !Array.isArray(item.metadataJson) &&
    Array.isArray((item.metadataJson as { skills?: unknown }).skills)
      ? ((item.metadataJson as { skills: string[] }).skills ?? []).join(", ")
      : "";
  return (
    <>
      <CourseCombobox
        className="field combobox-field"
        courses={courses}
        defaultValue={item?.courseId ?? ""}
        disabled={Boolean(item)}
        helperText={
          item
            ? "A badge version remains associated with its original centralized course."
            : "Search the centralized course this badge belongs to."
        }
        required
      />
      <label className="field">
        Badge Name
        <input defaultValue={item?.name} maxLength={191} name="name" required />
      </label>
      <label className="field">
        Grading Period
        <input
          defaultValue={item?.gradingPeriod ?? ""}
          maxLength={100}
          name="gradingPeriod"
          placeholder="Prelim, Midterm, Final"
        />
      </label>
      <label className="field">
        Issuing Institution
        <input
          defaultValue={item?.issuingInstitution ?? "Holy Angel University — School of Computing"}
          maxLength={191}
          name="issuingInstitution"
          required
        />
      </label>
      <label className="field">
        Validity Period (Days)
        <input
          defaultValue={item?.validityDays ?? ""}
          max="3650"
          min="1"
          name="validityDays"
          type="number"
        />
      </label>
      <RichTextEditor
        defaultValue={item?.description ?? ""}
        label="Description"
        name="description"
      />
      <RichTextEditor
        defaultValue={item?.competencies ?? ""}
        label="Competencies"
        name="competencies"
      />
      <RichTextEditor
        defaultValue={item?.assessmentCriteria ?? ""}
        label="Assessment Criteria"
        name="assessmentCriteria"
      />
      <label className="field full">
        Skills (comma-separated)
        <input defaultValue={skills} maxLength={1000} name="skills" />
      </label>
      <label className="field">
        Badge Artwork {item ? "(Optional replacement)" : ""}
        <input
          accept="image/png,image/jpeg,image/webp"
          name="image"
          required={requireImage}
          type="file"
        />
      </label>
    </>
  );
}
