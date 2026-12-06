"use client";

// Number input with the unit inside the right edge. Enter moves to the next
// field, Shift+Enter goes back, Ctrl+Enter saves and advances.

interface NumberWithUnitProps {
  id: string;
  label: string;
  value: number | string | null;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  error?: string;
  disabled?: boolean;
  onChange: (value: number | null) => void;
  onEnter?: (shift: boolean) => void;
}

export function NumberWithUnit({
  id,
  label,
  value,
  unit,
  min,
  max,
  step,
  error,
  disabled = false,
  onChange,
  onEnter,
}: NumberWithUnitProps) {
  return (
    <div className="relative">
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={Boolean(error)}
        disabled={disabled}
        min={min}
        max={max}
        step={step ?? "any"}
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(event) => {
          const raw = event.target.value;
          onChange(raw === "" ? null : Number(raw));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") onEnter?.(event.shiftKey);
        }}
        className={`w-full max-w-[420px] border-0 border-b bg-transparent px-1 py-2 pr-16 font-mono ${
          error ? "border-error" : "border-border"
        } focus:border-[var(--accent)] focus:shadow-none focus:outline-none ${disabled ? "text-muted" : ""}`}
      />
      {unit && (
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted">
          {unit}
        </span>
      )}
      {error && <p className="mt-1 text-error">{error}</p>}
    </div>
  );
}