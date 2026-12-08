"use client";

import { useState } from "react";

export type AcademicYearOption = {
  id: string;
  label: string;
  available: boolean;
  startYear: number;
  endYear: number;
};

export type AcademicCalendarOption = {
  id: string;
  code: string;
  name: string;
  available: boolean;
  currentPeriod: {
    id: string;
    academicYear: { id: string; label: string };
    term: { id: string; name: string };
  } | null;
};

export type AcademicTermOption = {
  id: string;
  calendarId: string;
  name: string;
  sequence: number;
  available: boolean;
};

type ClassAcademicPeriodFieldsProps = {
  years: AcademicYearOption[];
  calendars: AcademicCalendarOption[];
  terms: AcademicTermOption[];
  mode: "create" | "edit";
  defaultValue?: {
    academicYearId: string;
    academicCalendarId: string;
    academicTermId: string;
  } | null;
  existingPeriodId?: string | null;
  legacyLabel?: string | null;
};

export function ClassAcademicPeriodFields({
  years,
  calendars,
  terms,
  mode,
  defaultValue = null,
  existingPeriodId = null,
  legacyLabel = null,
}: ClassAcademicPeriodFieldsProps) {
  const calendarsWithCurrent = calendars.filter((calendar) => calendar.currentPeriod);
  const soleCurrent =
    mode === "create" && !defaultValue && calendarsWithCurrent.length === 1
      ? calendarsWithCurrent[0]
      : null;

  const [calendarId, setCalendarId] = useState(
    defaultValue?.academicCalendarId ?? soleCurrent?.id ?? "",
  );
  const [yearId, setYearId] = useState(
    defaultValue?.academicYearId ?? soleCurrent?.currentPeriod?.academicYear.id ?? "",
  );
  const [termId, setTermId] = useState(
    defaultValue?.academicTermId ?? soleCurrent?.currentPeriod?.term.id ?? "",
  );
  const [preserveLegacy, setPreserveLegacy] = useState(
    mode === "edit" && !existingPeriodId && Boolean(legacyLabel),
  );

  const calendarTerms = terms.filter((term) => term.calendarId === calendarId);
  const disabled = preserveLegacy;
  const configured = years.length > 0 && calendars.length > 0 && terms.length > 0;

  return (
    <>
      <input
        name="academicPeriodMode"
        type="hidden"
        value={preserveLegacy ? "preserve" : "period"}
      />
      {mode === "edit" ? (
        <div className="field full">
          <span>Current academic period</span>
          <p className="muted">
            {legacyLabel
              ? `Legacy period: ${legacyLabel}`
              : defaultValue
                ? "The selected catalog period is preserved unless changed below."
                : "No authoritative academic period is assigned."}
          </p>
          {!existingPeriodId && legacyLabel ? (
            <label className="confirmation-control">
              <input
                checked={preserveLegacy}
                name="preserveLegacyPeriod"
                onChange={(event) => setPreserveLegacy(event.currentTarget.checked)}
                type="checkbox"
              />
              <span>Keep the existing legacy academic period</span>
            </label>
          ) : null}
        </div>
      ) : null}
      {!configured ? (
        <p className="notice error field full" role="status">
          An Administrator must configure academic years, calendars and terms before classes can be
          saved.
        </p>
      ) : null}
      <label className="field">
        Academic Calendar
        <select
          aria-label="Academic Calendar"
          disabled={disabled}
          name="academicCalendarId"
          onChange={(event) => {
            const nextCalendarId = event.currentTarget.value;
            setCalendarId(nextCalendarId);
            if (
              termId &&
              !terms.some((term) => term.id === termId && term.calendarId === nextCalendarId)
            ) {
              setTermId("");
            }
          }}
          required={!disabled}
          value={calendarId}
        >
          <option value="">Select academic calendar</option>
          {calendars.map((calendar) => (
            <option
              disabled={!calendar.available && calendar.id !== calendarId}
              key={calendar.id}
              value={calendar.id}
            >
              {calendar.name} ({calendar.code}){calendar.available ? "" : " — unavailable"}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Academic Year
        <select
          aria-label="Academic Year"
          disabled={disabled}
          name="academicYearId"
          onChange={(event) => setYearId(event.currentTarget.value)}
          required={!disabled}
          value={yearId}
        >
          <option value="">Select academic year</option>
          {years.map((year) => (
            <option disabled={!year.available && year.id !== yearId} key={year.id} value={year.id}>
              {year.label}
              {year.available ? "" : " — unavailable"}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Academic Term
        <select
          aria-label="Academic Term"
          disabled={disabled || !calendarId}
          name="academicTermId"
          onChange={(event) => setTermId(event.currentTarget.value)}
          required={!disabled}
          value={termId}
        >
          <option value="">
            {calendarId ? "Select academic term" : "Select academic calendar first"}
          </option>
          {calendarTerms.map((term) => (
            <option disabled={!term.available && term.id !== termId} key={term.id} value={term.id}>
              {term.name}
              {term.available ? "" : " — unavailable"}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
