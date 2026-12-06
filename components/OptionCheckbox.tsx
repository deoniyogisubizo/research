"use client";

// Checkbox rows printed like the PDF questionnaire: an empty square on the
// left, the option text beside it, one per line, and "Other:" with a blank
// line for the free-text entry, exactly as the PDF prints it.

import type { FieldOption } from "@/config/types";
import { CheckboxIcon } from "./CheckboxIcon";

interface OptionCheckboxProps {
  name: string;
  label: string;
  options: FieldOption[];
  values: string[];
  exclusiveOption?: string;
  onChange: (values: string[]) => void;
  otherText?: string | null;
  onOtherChange?: (text: string) => void;
  disabled?: boolean;
  error?: string;
  helpText?: string;
  required?: boolean;
}

export function OptionCheckbox({
  name,
  label,
  options,
  values,
  exclusiveOption,
  onChange,
  otherText,
  onOtherChange,
  disabled = false,
}: OptionCheckboxProps) {
  const currentValues = values ?? [];

  const toggle = (value: string) => {
    const withoutNone = exclusiveOption ? currentValues.filter((v) => v !== exclusiveOption) : currentValues;
    if (exclusiveOption && value === exclusiveOption) {
      if (currentValues.includes(value)) onChange([]);
      else onChange([value]);
      return;
    }
    if (withoutNone.includes(value)) {
      onChange(withoutNone.filter((v) => v !== value));
    } else {
      onChange([...withoutNone, value]);
    }
  };

  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      {options.map((option) => {
        const active = currentValues.includes(option.value);
        return (
          <label
            key={option.value}
            className={`flex min-h-[36px] cursor-pointer items-center gap-3 ${
              disabled ? "cursor-not-allowed opacity-60" : ""
            }`}
          >
            <input
              type="checkbox"
              name={name}
              value={option.value}
              checked={active}
              disabled={disabled}
              onChange={() => toggle(option.value)}
              className="peer sr-only"
            />
            <CheckboxIcon checked={active} disabled={disabled} />
            <span className={`text-[14px] ${active ? "font-medium" : ""}`}>{option.label}</span>
          </label>
        );
      })}
      {onOtherChange && (
        <label
          className={`flex min-h-[36px] cursor-pointer items-center gap-3 ${
            disabled ? "cursor-not-allowed opacity-60" : ""
          }`}
        >
          <input
            type="checkbox"
            name={name}
            value="__other__"
            checked={currentValues.includes("__other__")}
            disabled={disabled}
            onChange={() => toggle("__other__")}
            className="peer sr-only"
          />
          <CheckboxIcon checked={currentValues.includes("__other__")} disabled={disabled} />
          <span className="flex flex-1 items-center gap-2">
            <span className="text-[14px]">Other:</span>
            <input
              type="text"
              aria-label={`${label} - other`}
              value={otherText ?? ""}
              onChange={(event) => onOtherChange?.(event.target.value)}
              placeholder="Please specify"
              disabled={disabled || !currentValues.includes("__other__")}
              className="min-w-[160px] flex-1 max-w-[420px] border-0 border-b border-[var(--border)] bg-transparent px-1 py-1 placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:shadow-none focus:outline-none disabled:opacity-50"
            />
          </span>
        </label>
      )}
    </div>
  );
}