"use client";

// Radio group rendered as segmented buttons, 44px tall, one-tap selection.
// Keys 1-9 pick an option when the group is focused; arrows move between.

import { useRef } from "react";
import type { FieldOption } from "@/config/types";

interface SegmentedRadioProps {
  name: string;
  label: string;
  options: FieldOption[];
  value: string | number | null;
  stacked?: boolean;
  onChange: (value: string) => void;
  onKeyDown?: (event: React.KeyboardEvent) => void;
  autoTag?: boolean;
  disabled?: boolean;
}

export function SegmentedRadio({
  name,
  label,
  options,
  value,
  stacked = false,
  onChange,
  onKeyDown,
  autoTag = false,
  disabled = false,
}: SegmentedRadioProps) {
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
    const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>("button[role='radio']");
    buttons?.[next]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className={`flex gap-1 ${stacked ? "flex-col" : "flex-wrap"}`}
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
          return;
        }
        onKeyDown?.(event);
      }}
    >
      {options.map((option, index) => {
        const selected = current === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.label}
            disabled={disabled}
            name={name}
            onClick={() => onChange(option.value)}
            className={`min-h-[44px] rounded border px-3 py-2 text-left transition-colors ${
              selected
                ? "option-active font-medium"
                : "border-border bg-bg hover:border-accent"
            }`}
          >
            <span className="flex items-start gap-2">
              {index < 9 && (
                <span className="mt-0.5 shrink-0 rounded border border-border px-1 font-mono text-[10px] leading-4 text-muted">
                  {index + 1}
                </span>
              )}
              <span>{option.label}</span>
            </span>
          </button>
        );
      })}
      {autoTag && (
        <span className="ml-1 self-center rounded border border-border px-1 text-[10px] uppercase tracking-wide text-muted">
          auto
        </span>
      )}
    </div>
  );
}