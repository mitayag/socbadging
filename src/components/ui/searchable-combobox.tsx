"use client";

import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

export type SearchableComboboxOption = {
  value: string;
  label: string;
  searchText?: string;
  syncValue?: string;
  syncValues?: Record<string, string>;
};

export type SearchableComboboxProps = {
  name: string;
  label: string;
  options: SearchableComboboxOption[];
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  optional?: boolean;
  optionalLabel?: string;
  helperText?: string;
  syncInputName?: string;
  syncInputNames?: string[];
  disabled?: boolean;
  emptyMessage?: string;
  className?: string;
};

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en-US");
}

export function SearchableCombobox({
  name,
  label,
  options,
  defaultValue = "",
  placeholder = "Search...",
  required = false,
  optional = false,
  optionalLabel = "No selection",
  helperText,
  syncInputName,
  syncInputNames,
  disabled = false,
  emptyMessage = "No matching results.",
  className = "field combobox-field",
}: SearchableComboboxProps) {
  const baseId = useId();
  const inputId = `${baseId}-input`;
  const listId = `${baseId}-listbox`;
  const helperId = `${baseId}-help`;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [selected, setSelected] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const uniqueOptions = useMemo(() => {
    const seen = new Set<string>();
    return options.filter((option) => {
      if (seen.has(option.value)) return false;
      seen.add(option.value);
      return true;
    });
  }, [options]);

  const selectedOption = useMemo(
    () => uniqueOptions.find((option) => option.value === selected) ?? null,
    [selected, uniqueOptions],
  );

  const filtered = useMemo(() => {
    const term = normalize(query);
    if (!term) return uniqueOptions;
    return uniqueOptions.filter((option) =>
      normalize(option.searchText ?? option.label).includes(term),
    );
  }, [query, uniqueOptions]);

  const displayValue = open ? query : (selectedOption?.label ?? "");

  useEffect(() => {
    if (!inputRef.current) return;
    inputRef.current.setCustomValidity(
      required && !selected ? `Select ${label.toLocaleLowerCase("en-US")} from the list.` : "",
    );
  }, [label, required, selected]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const active = listRef.current.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (active && typeof active.scrollIntoView === "function") {
      active.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  function syncSiblingInput(option: SearchableComboboxOption) {
    const names = syncInputNames?.length ? syncInputNames : syncInputName ? [syncInputName] : [];
    if (!names.length || !containerRef.current) return;
    const form = containerRef.current.closest("form");
    for (const inputName of names) {
      const target = form?.elements.namedItem(inputName);
      if (target instanceof HTMLInputElement) {
        target.value = option.syncValues?.[inputName] ?? option.syncValue ?? option.value;
      }
    }
  }

  function openList() {
    if (disabled) return;
    setOpen(true);
    setQuery("");
    const selectedIndex = uniqueOptions.findIndex((option) => option.value === selected);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
  }

  function closeList() {
    setOpen(false);
    setQuery("");
  }

  function choose(option: SearchableComboboxOption) {
    setSelected(option.value);
    syncSiblingInput(option);
    closeList();
  }

  function clearSelection() {
    setSelected("");
    const names = syncInputNames?.length ? syncInputNames : syncInputName ? [syncInputName] : [];
    if (names.length && containerRef.current) {
      const form = containerRef.current.closest("form");
      for (const inputName of names) {
        const target = form?.elements.namedItem(inputName);
        if (target instanceof HTMLInputElement) target.value = "";
      }
    }
    closeList();
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(Math.max(filtered.length - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      if (open && filtered[activeIndex]) {
        event.preventDefault();
        choose(filtered[activeIndex]);
      }
      return;
    }
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        closeList();
      }
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      setQuery("");
    }
  }

  const activeOption = open ? filtered[activeIndex] : undefined;

  return (
    <div className={className} ref={containerRef}>
      <label htmlFor={inputId}>{label}</label>
      <div className={`combobox${open ? " open" : ""}`}>
        <div className="combobox-control">
          <span aria-hidden="true" className="combobox-icon">
            <Search size={16} />
          </span>
          <input
            aria-activedescendant={activeOption ? `${baseId}-option-${activeIndex}` : undefined}
            aria-autocomplete="list"
            aria-controls={listId}
            aria-describedby={helperText ? helperId : undefined}
            aria-expanded={open}
            aria-required={required}
            autoComplete="off"
            className="combobox-input"
            disabled={disabled}
            id={inputId}
            onBlur={() => {
              window.setTimeout(() => {
                if (!containerRef.current?.contains(document.activeElement)) closeList();
              }, 0);
            }}
            onChange={(event) => {
              setOpen(true);
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onClick={() => {
              if (!open) openList();
            }}
            onFocus={() => {
              if (!open) openList();
            }}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            ref={inputRef}
            role="combobox"
            type="text"
            value={displayValue}
          />
          <span className="combobox-indicator">
            {optional && selected ? (
              <button
                aria-label={`Clear ${label.toLocaleLowerCase("en-US")}`}
                className="combobox-clear"
                onClick={(event) => {
                  event.preventDefault();
                  clearSelection();
                }}
                tabIndex={-1}
                type="button"
              >
                <X aria-hidden="true" size={14} />
              </button>
            ) : (
              <ChevronDown aria-hidden="true" size={16} />
            )}
          </span>
        </div>
        <input name={name} type="hidden" value={selected} />
        {open ? (
          <ul
            aria-label={`${label} options`}
            className="combobox-list"
            id={listId}
            ref={listRef}
            role="listbox"
          >
            {optional ? (
              <li
                aria-selected={!selected}
                className={`combobox-option${!selected ? " selected" : ""}`}
                data-index={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setSelected("");
                  closeList();
                }}
                role="option"
              >
                <span className="combobox-option-label">{optionalLabel}</span>
              </li>
            ) : null}
            {filtered.length ? (
              filtered.map((option, index) => (
                <li
                  aria-selected={option.value === selected}
                  className={`combobox-option${index === activeIndex ? " active" : ""}${
                    option.value === selected ? " selected" : ""
                  }`}
                  data-index={index}
                  id={`${baseId}-option-${index}`}
                  key={option.value}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                  role="option"
                >
                  <span className="combobox-option-label">{option.label}</span>
                  {option.value === selected ? (
                    <Check aria-hidden="true" className="combobox-option-check" size={16} />
                  ) : null}
                </li>
              ))
            ) : (
              <li className="combobox-empty" role="presentation">
                {emptyMessage}
              </li>
            )}
          </ul>
        ) : null}
      </div>
      {helperText ? <small id={helperId}>{helperText}</small> : null}
    </div>
  );
}
