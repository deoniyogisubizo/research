"use client";

// Radio rows printed like the PDF questionnaire: an empty oval on the left and
// the option text beside it, one per line.

import { useRef } from "react";
import type { FieldOption } from "@/config/types";
import { RadioIcon } from "./RadioIcon";

interface OptionRadioProps {
  name: string;
  label: string;
  options: FieldOption[];
  value: string | number | null;
  stacked?: boolean;
  onChange: (value: string) => void;
  onKeyDown?: (event: React.KeyboardEvent) => void;
  autoTag?: boolean;
  disabled?: boolean;
  error?: string;
  helpText?: string;
  required?: boolean;
}

export function OptionRadio({
  name,
  label,
  options,
  value,
  onChange,
  onKeyDown,
  disabled = false,
}: OptionRadioProps) {
  const groupRef = useRef<HTMLDivElement>(null);
  const current = value === null || value === undefined ? null : String(value);

  const selectByIndex = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
  };

  const move = (direction: 1 | -1) => {
    if (!current) {
      selectByIndex(0);
      return;
    }
    const index = options.findIndex((option) => option.value === current);
    const next = Math.min(options.length - 1, Math.max(0, index + direction));
    onChange(options[next].value);
    const buttons = groupRef.current?.querySelectorAll<HTMLElement>("label");
    buttons?.[next]?.querySelector("input")?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className="flex flex-col gap-1"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          move(1);
          return;
        }
        if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          move(-1);
          return;
        }
        if (/^[1-9]$/.test(event.key)) {
          const index = Number(event.key) - 1;
          if (index < options.length) {
            event.preventDefault();
            selectByIndex(index);
          }
        }
        onKeyDown?.(event);
      }}
    >
      {options.map((option) => {
        const selected = current === option.value;
        return (
          <label
            key={option.value}
            className={`flex min-h-[36px] cursor-pointer items-center gap-3 ${
              disabled ? "cursor-not-allowed opacity-60" : ""
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={selected}
              disabled={disabled}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <RadioIcon checked={selected} disabled={disabled} />
            <span className={`text-[14px] ${selected ? "font-medium" : ""}`}>{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}