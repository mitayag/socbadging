import type { BadgeDefinitionVersion } from "@prisma/client";

import { CourseCombobox } from "@/components/courses/course-combobox";
import { RichTextEditor } from "@/components/ui/rich-text-editor";

type BadgeVersionFieldItem = Pick<
  BadgeDefinitionVersion,
  "name" | "description" | "criteria" | "assessmentCriteria" | "validityDays" | "metadataJson"
> & { courseId: string };

function metadataObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function metadataSkills(value: unknown) {
  const metadata = metadataObject(value);
  return Array.isArray(metadata.skills)
    ? metadata.skills.filter((skill): skill is string => typeof skill === "string").join(", ")
    : "";
}

function metadataAlignment(value: unknown) {
  const metadata = metadataObject(value);
  const source = Array.isArray(metadata.alignment) ? metadata.alignment[0] : metadata.alignment;
  const alignment = metadataObject(source);
  const name =
    typeof alignment.name === "string"
      ? alignment.name
      : typeof alignment.targetName === "string"
        ? alignment.targetName
        : "";
  const url =
    typeof alignment.url === "string"
      ? alignment.url
      : typeof alignment.targetUrl === "string"
        ? alignment.targetUrl
        : "";
  return { name, url };
}

export function BadgeVersionFields({
  courses,
  item,
  requireImage,
}: {
  courses: Array<{ id: string; code: string; title: string }>;
  item?: BadgeVersionFieldItem;
  requireImage: boolean;
}) {
  const skills = metadataSkills(item?.metadataJson);
  const alignment = metadataAlignment(item?.metadataJson);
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
        Name
        <input defaultValue={item?.name} maxLength={191} name="name" required />
      </label>
      <RichTextEditor
        defaultValue={item?.description ?? ""}
        label="Description"
        name="description"
      />
      <RichTextEditor
        defaultValue={item?.assessmentCriteria || item?.criteria || ""}
        label="Criteria"
        name="criteria"
      />
      <label className="field">
        Skills, Comma-Separated
        <input defaultValue={skills} maxLength={1000} name="skills" />
      </label>
      <label className="field">
        Alignment Name
        <input defaultValue={alignment.name} maxLength={191} name="alignmentName" />
      </label>
      <label className="field">
        Alignment URL
        <input defaultValue={alignment.url} name="alignmentUrl" type="url" />
      </label>
      <label className="field">
        Expiration Days (Optional)
        <input
          defaultValue={item?.validityDays ?? ""}
          max="3650"
          min="1"
          name="validityDays"
          type="number"
        />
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
