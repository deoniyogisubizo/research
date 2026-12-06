"use client";

// Checkbox group rendered as toggle chips. "None" is exclusive: selecting it
// clears the others, selecting any other clears None.

import type { FieldOption } from "@/config/types";

interface ChipCheckboxProps {
  label: string;
  options: FieldOption[];
  values: string[];
  exclusiveOption?: string;
  onChange: (values: string[]) => void;
  otherText?: string | null;
  onOtherChange?: (text: string) => void;
  error?: string;
}

export function ChipCheckbox({
  label,
  options,
  values,
  exclusiveOption,
  onChange,
  otherText,
  onOtherChange,
  error,
}: ChipCheckboxProps) {
  const toggle = (value: string) => {
    const current = values ?? [];
    if (exclusiveOption && value === exclusiveOption) {
      if (current.includes(value)) onChange([]);
      else onChange([value]);
      return;
    }
    const withoutNone = exclusiveOption ? current.filter((v) => v !== exclusiveOption) : current;
    if (withoutNone.includes(value)) {
      onChange(withoutNone.filter((v) => v !== value));
    } else {
      onChange([...withoutNone, value]);
    }
  };

  return (
    <div role="group" aria-label={label}>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => {
          const active = (values ?? []).includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              role="checkbox"
              aria-checked={active}
              onClick={() => toggle(option.value)}
              className={`min-h-[36px] rounded border px-3 py-1.5 transition-colors ${
                active ? "option-active font-medium" : "border-border bg-bg hover:border-accent"
              }`}
            >
              {option.label}
            </button>
          );
        })}
        {onOtherChange && (
          <input
            type="text"
            aria-label={`${label} - other`}
            value={otherText ?? ""}
            onChange={(event) => onOtherChange(event.target.value)}
            placeholder="Other"
            className="min-h-[36px] min-w-[160px] rounded border border-border bg-bg px-2 py-1 placeholder:text-muted"
          />
        )}
      </div>
      {error && <p className="mt-1 text-error">{error}</p>}
    </div>
  );
}