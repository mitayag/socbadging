"use client";

import { useState } from "react";

export function StartYearField({ defaultValue = "" }: { defaultValue?: string }) {
  const [startYear, setStartYear] = useState(defaultValue);
  const parsed = /^\d{4}$/.test(startYear) ? Number(startYear) : null;
  return (
    <>
      <label className="field">
        Starting Year
        <input
          inputMode="numeric"
          max={2999}
          min={1900}
          name="startYear"
          onChange={(event) => setStartYear(event.currentTarget.value)}
          pattern="\d{4}"
          placeholder="2027"
          required
          type="number"
          value={startYear}
        />
      </label>
      <p className="muted field">
        Ending Year
        <output>{parsed ? parsed + 1 : "Calculated automatically"}</output>
      </p>
    </>
  );
}
