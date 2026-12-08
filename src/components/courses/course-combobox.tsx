"use client";

import {
  SearchableCombobox,
  type SearchableComboboxOption,
} from "@/components/ui/searchable-combobox";

export type CourseComboboxOption = {
  id: string;
  code: string;
  title: string;
};

export type CourseComboboxProps = {
  courses: CourseComboboxOption[];
  name?: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  optional?: boolean;
  optionalLabel?: string;
  helperText?: string;
  syncInputName?: string;
  syncInputNames?: string[];
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
};

export function formatCourseLabel(course: Pick<CourseComboboxOption, "code" | "title">) {
  return `${course.code} — ${course.title}`;
}

export function CourseCombobox({
  courses,
  name = "courseId",
  label = "Associated Course",
  defaultValue = "",
  placeholder = "Search course code or title...",
  required = false,
  optional = false,
  optionalLabel = "No course selected",
  helperText,
  syncInputName,
  syncInputNames,
  emptyMessage = "No courses match your search.",
  disabled = false,
  className,
}: CourseComboboxProps) {
  const options: SearchableComboboxOption[] = courses.map((course) => ({
    value: course.id,
    label: formatCourseLabel(course),
    searchText: `${course.code} ${course.title}`,
    syncValue: course.code,
    syncValues: { courseCode: course.code, title: course.title },
  }));

  return (
    <SearchableCombobox
      className={className}
      defaultValue={defaultValue}
      disabled={disabled}
      emptyMessage={emptyMessage}
      helperText={helperText}
      label={label}
      name={name}
      optional={optional}
      optionalLabel={optionalLabel}
      options={options}
      placeholder={placeholder}
      required={required}
      syncInputName={syncInputName}
      syncInputNames={syncInputNames}
    />
  );
}
