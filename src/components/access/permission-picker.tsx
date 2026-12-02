"use client";

import { useState } from "react";

type Catalogue = ReadonlyArray<{
  group: string;
  permissions: ReadonlyArray<{ key: string; label: string }>;
}>;

export function PermissionPicker({
  catalogue,
  selected = [],
}: {
  catalogue: Catalogue;
  selected?: string[];
}) {
  const [query, setQuery] = useState("");
  const chosen = new Set(selected);
  const term = query.trim().toLowerCase();
  return (
    <div className="permission-picker">
      <label className="field full">
        Search permissions
        <input
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by permission name or group"
          type="search"
          value={query}
        />
      </label>
      <div className="permission-groups">
        {catalogue.map((group) => {
          const permissions = group.permissions.filter(
            (permission) =>
              !term ||
              permission.label.toLowerCase().includes(term) ||
              permission.key.toLowerCase().includes(term) ||
              group.group.toLowerCase().includes(term),
          );
          if (!permissions.length) return null;
          return (
            <fieldset className="permission-group" key={group.group}>
              <legend>{group.group}</legend>
              <div className="permission-grid">
                {permissions.map((permission) => (
                  <label className="check-field" key={permission.key}>
                    <input
                      defaultChecked={chosen.has(permission.key)}
                      name="permissions"
                      type="checkbox"
                      value={permission.key}
                    />
                    {permission.label}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>
      {term ? null : <p className="muted">Grouped permissions; use search to narrow the list.</p>}
    </div>
  );
}
