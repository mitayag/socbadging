"use client";

import { useEffect, useId, useRef, useState } from "react";

import {
  ACADEMIC_YEAR_MESSAGE,
  ACADEMIC_YEAR_PATTERN,
  normalizeAcademicYear,
} from "@/modules/classes/academic-year";

type AcademicYearFieldProps = {
  defaultValue?: string;
  name?: string;
  required?: boolean;
};

export function AcademicYearField({
  defaultValue = "",
  name = "academicYear",
  required = true,
}: AcademicYearFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [value, setValue] = useState(() => normalizeAcademicYear(defaultValue) ?? defaultValue);
  const [touched, setTouched] = useState(() => defaultValue.trim() !== "");
  const error = touched && !normalizeAcademicYear(value) ? ACADEMIC_YEAR_MESSAGE : null;

  useEffect(() => {
    inputRef.current?.setCustomValidity(error ?? "");
  }, [error]);

  function handleBlur() {
    const normalized = normalizeAcademicYear(value);
    if (normalized && normalized !== value) setValue(normalized);
  }

  return (
    <div className="field">
      <label htmlFor={inputId}>Academic Year</label>
      <input
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        id={inputId}
        maxLength={32}
        name={name}
        onBlur={handleBlur}
        onChange={(event) => {
          setTouched(true);
          setValue(event.currentTarget.value);
        }}
        pattern={ACADEMIC_YEAR_PATTERN}
        placeholder="2026-2027"
        ref={inputRef}
        required={required}
        value={value}
      />
      {error ? (
        <small className="field-error" id={errorId} role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}
