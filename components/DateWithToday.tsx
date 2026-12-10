"use client";

// Date input with a "Today" button beside it.

import { isoDay, toDayInput } from "@/lib/dates";

interface DateWithTodayProps {
  id: string;
  label: string;
  value: string | null;
  error?: string;
  onChange: (value: string | null) => void;
  onEnter?: (shift: boolean) => void;
}

export function DateWithToday({ id, label, value, error, onChange, onEnter }: DateWithTodayProps) {
  // <input type="date"> only accepts YYYY-MM-DD. Mongo hands dates back as ISO
  // datetimes, so normalise here too: without this the browser drops the value
  // and the field looks unsaved after navigating away and back.
  const dayValue = toDayInput(value);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        id={id}
        type="date"
        aria-label={label}
        aria-invalid={Boolean(error)}
        value={dayValue ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onEnter?.(event.shiftKey);
        }}
        className={`w-full max-w-[320px] border-0 border-b bg-transparent px-1 py-2 font-mono ${
          error ? "border-error" : "border-border"
        } focus:border-[var(--accent)] focus:shadow-none focus:outline-none`}
      />
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(isoDay(new Date()))}
          className="min-h-[40px] rounded border border-border px-2 py-1 text-muted hover:border-accent hover:text-accent"
        >
          Today
        </button>
        {dayValue && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="min-h-[40px] rounded border border-border px-2 py-1 text-muted hover:border-accent hover:text-accent"
            aria-label={`Clear ${label}`}
          >
            Clear
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-error">{error}</p>}
    </div>
  );
}