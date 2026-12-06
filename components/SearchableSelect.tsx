"use client";

// Searchable select used for lists longer than 8 options (valve brand).
// Filters as you type; keyboard: arrows move, Enter selects, Esc closes.

import { useEffect, useMemo, useRef, useState } from "react";
import type { FieldOption } from "@/config/types";

interface SearchableSelectProps {
  id: string;
  label: string;
  options: FieldOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
}

export function SearchableSelect({ id, label, options, value, onChange, placeholder }: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((option) => option.label.toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const selected = options.find((option) => option.value === value) ?? null;

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        aria-label={label}
        autoComplete="off"
        value={open ? query : (selected?.label ?? "")}
        placeholder={placeholder ?? "Search..."}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => Math.min(filtered.length - 1, index + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(0, index - 1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            const option = filtered[active];
            if (option) {
              onChange(option.value);
              setOpen(false);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        className="w-full max-w-[420px] rounded border border-border bg-bg px-2 py-2"
      />
      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded border border-border bg-surface py-1"
        >
          {filtered.length === 0 && <li className="px-2 py-1.5 text-muted">No match</li>}
          {filtered.map((option, index) => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              onMouseDown={(event) => {
                event.preventDefault();
                onChange(option.value);
                setOpen(false);
              }}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-2 py-1.5 ${
                index === active ? "bg-focus-tint" : ""
              } ${option.value === value ? "font-medium" : ""}`}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange(null);
            inputRef.current?.focus();
          }}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded px-1 text-muted hover:text-error"
          aria-label={`Clear ${label}`}
        >
          x
        </button>
      )}
    </div>
  );
}