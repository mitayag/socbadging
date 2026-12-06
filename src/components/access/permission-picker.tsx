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
  const [chosen, setChosen] = useState(() => new Set(selected));
  const term = query.trim().toLowerCase();
  const groups = catalogue
    .map((group) => ({
      ...group,
      permissions: group.permissions.filter(
        (permission) =>
          !term ||
          permission.label.toLowerCase().includes(term) ||
          permission.key.toLowerCase().includes(term) ||
          group.group.toLowerCase().includes(term),
      ),
    }))
    .filter((group) => group.permissions.length > 0);
  const visibleKeys = new Set(
    groups.flatMap((group) => group.permissions.map((permission) => permission.key)),
  );

  function toggle(key: string, checked: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  return (
    <div className="permission-picker">
      <div className="form-section-heading">
        <h3>Individual permissions</h3>
        <p className="muted">
          Optional extra permissions beyond the selected role templates. Search filters only the
          visible list; current selections are retained.
        </p>
      </div>
      <label className="field full permission-search">
        Search permissions
        <input
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by permission name or group"
          type="search"
          value={query}
        />
      </label>
      {groups.length ? (
        <div className="permission-groups">
          {groups.map((group) => (
            <fieldset className="permission-group" key={group.group}>
              <legend>{group.group}</legend>
              <div className="permission-grid">
                {group.permissions.map((permission) => (
                  <label className="check-field" key={permission.key}>
                    <input
                      checked={chosen.has(permission.key)}
                      name="permissions"
                      onChange={(event) => toggle(permission.key, event.target.checked)}
                      type="checkbox"
                      value={permission.key}
                    />
                    <span>{permission.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      ) : (
        <p className="empty-state">No permissions match this search.</p>
      )}
      {[...chosen]
        .filter((key) => !visibleKeys.has(key))
        .map((key) => (
          <input key={key} name="permissions" type="hidden" value={key} />
        ))}
      {term ? (
        <p className="muted permission-filter-note">
          {visibleKeys.size} matching permission{visibleKeys.size === 1 ? "" : "s"}. Hidden
          selections remain included when the form is submitted.
        </p>
      ) : (
        <p className="muted permission-filter-note">
          Grouped permissions; use search to narrow the list.
        </p>
      )}
    </div>
  );
}
