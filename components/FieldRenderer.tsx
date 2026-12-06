"use client";

// Renders one registry field. The layout copies the printed questionnaire:
// one column, "N. Question" with the instruction line the PDF prints
// ("Mark only one oval." / "Check all that apply."), plain oval and checkbox
// rows, and underline blanks for short answers.

import type { FieldDef } from "@/config/types";
import { OptionRadio } from "./OptionRadio";
import { OptionCheckbox } from "./OptionCheckbox";
import { NumberWithUnit } from "./NumberWithUnit";
import { DateWithToday } from "./DateWithToday";
import { SearchableSelect } from "./SearchableSelect";
import { Plus, Trash2 } from "lucide-react";

interface FieldRendererProps {
  field: FieldDef;
  value: unknown;
  otherValue?: string | null;
  error?: string;
  derivedTag?: boolean;
  disabled?: boolean;
  conditional?: boolean;
  onChange: (key: string, value: unknown) => void;
  onOtherChange?: (key: string, value: string) => void;
  onEnter?: (shift: boolean) => void;
  onGroupChange?: (key: string, value: unknown) => void;
}

// Instruction lines, worded exactly as the PDF prints them.
const RADIO_INSTRUCTION = "Mark only one oval.";
const CHECKBOX_INSTRUCTION = "Check all that apply.";

export function FieldShell({
  label,
  unit,
  required,
  autoTag,
  helpText,
  error,
  children,
  wide: _wide,
  instruction,
  conditional: _conditional,
  q,
  tag,
}: {
  label: string;
  unit?: string;
  required?: boolean;
  autoTag?: boolean;
  helpText?: string;
  error?: string;
  children: React.ReactNode;
  wide?: boolean;
  instruction?: string;
  conditional?: boolean;
  /** Question number from the questionnaire, printed as "N." like the PDF. */
  q?: number;
  /** Small tag printed after the label, e.g. "Dropdown" as in the PDF. */
  tag?: string;
}) {
  return (
    <div className="py-2.5">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
        {q !== undefined && (
          <span className="font-mono text-[14px] tabular-nums text-[var(--text-muted)]">{q}.</span>
        )}
        <span className="font-semibold text-[15px] text-[var(--text)]">
          {label}
          {required && <span className="ml-1 text-[var(--error)]">*</span>}
        </span>
        {unit && <span className="text-[12px] text-[var(--text-muted)]">({unit})</span>}
        {tag && (
          <span className="rounded border border-[var(--border)] px-1 text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
            {tag}
          </span>
        )}
        {autoTag && (
          <span className="rounded border border-[var(--border)] px-1 text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
            auto
          </span>
        )}
      </div>
      {instruction && <p className="mb-2 text-[12px] italic text-[var(--text-muted)]">{instruction}</p>}
      <div className="pl-0">{children}</div>
      {helpText && !error && <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">{helpText}</p>}
      {error && <p className="mt-1.5 text-[12px] text-[var(--error)]">{error}</p>}
    </div>
  );
}

export function FieldRenderer({
  field,
  value,
  otherValue,
  error,
  derivedTag = false,
  disabled = false,
  conditional = false,
  onChange,
  onOtherChange,
  onEnter,
  onGroupChange,
}: FieldRendererProps) {
  const fieldId = `field-${field.key}`;

  if (field.kind === "group" && field.subFields) {
    const isArray = Boolean(field.array);
    const items = isArray ? ((value as any[]) ?? []) : [value ?? {}];
    const max = field.maxItems ?? 3;

    const updateItem = (index: number, subKey: string, subValue: unknown) => {
      if (!isArray) {
        onGroupChange?.(field.key, { ...(value as object), [subKey]: subValue });
        return;
      }
      const list = [...((value as any[]) ?? [])];
      list[index] = { ...(list[index] ?? {}), [subKey]: subValue };
      onGroupChange?.(field.key, list);
    };
    const addItem = () => {
      if (!isArray) return;
      const list = [...((value as any[]) ?? [])];
      if (list.length >= max) return;
      list.push({});
      onGroupChange?.(field.key, list);
    };
    const removeItem = (index: number) => {
      if (!isArray) return;
      const list = [...((value as any[]) ?? [])];
      list.splice(index, 1);
      onGroupChange?.(field.key, list);
    };

    return (
      <FieldShell
        label={field.label}
        q={field.q}
        required={field.required}
        helpText={field.helpText}
        error={error}
        conditional={conditional}
      >
        <div className="space-y-4">
          {items.map((item, index) => (
            <div key={index} className="space-y-3">
              {field.subFields!.map((sub) => {
                const subValue = (item as Record<string, any>)?.[sub.key] ?? null;
                if (sub.kind === "radio" && sub.options) {
                  return (
                    <div key={sub.key}>
                      <p className="mb-1.5 text-[13px] font-medium text-[var(--text)]">
                        {sub.q !== field.q ? `${sub.q}. ` : ""}
                        {sub.label}
                      </p>
                      <OptionRadio
                        name={`${field.key}.${index}.${sub.key}`}
                        label={sub.label}
                        options={sub.options}
                        value={subValue}
                        stacked={true}
                        disabled={disabled}
                        onChange={(next) => updateItem(index, sub.key, next)}
                        onKeyDown={() => {}}
                      />
                    </div>
                  );
                }
                if (sub.kind === "select" && sub.searchable) {
                  return (
                    <div key={sub.key}>
                      <p className="mb-1.5 text-[12px] text-[var(--text-muted)]">{sub.label}</p>
                      <SearchableSelect
                        id={`${field.key}.${index}.${sub.key}`}
                        label={sub.label}
                        options={sub.options ?? []}
                        value={subValue}
                        onChange={(next) => updateItem(index, sub.key, next)}
                        placeholder="Search brand"
                      />
                    </div>
                  );
                }
                if (sub.kind === "checkbox") {
                  return (
                    <div key={sub.key}>
                      <p className="mb-1.5 text-[13px] font-medium text-[var(--text)]">{sub.label}</p>
                      <OptionCheckbox
                        name={`${field.key}.${index}.${sub.key}`}
                        label={sub.label}
                        options={sub.options ?? []}
                        values={(subValue as string[]) ?? []}
                        onChange={(next) => updateItem(index, sub.key, next)}
                        disabled={disabled}
                      />
                    </div>
                  );
                }
                if (sub.kind === "text") {
                  return (
                    <div key={sub.key}>
                      <p className="mb-1.5 text-[13px] font-medium text-[var(--text)]">{sub.label}</p>
                      <input
                        id={`${field.key}.${index}.${sub.key}`}
                        type="text"
                        aria-label={sub.label}
                        value={typeof subValue === "string" ? subValue : ""}
                        onChange={(event) => updateItem(index, sub.key, event.target.value || null)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") onEnter?.(event.shiftKey);
                        }}
                        disabled={disabled}
                        className="w-full max-w-[560px] border-0 border-b border-[var(--border)] bg-transparent px-1 py-2 focus:border-[var(--accent)] focus:shadow-none focus:outline-none"
                      />
                    </div>
                  );
                }
                if (sub.kind === "date") {
                  return (
                    <div key={sub.key}>
                      <p className="mb-1.5 text-[13px] font-medium text-[var(--text)]">{sub.label}</p>
                      <DateWithToday
                        id={`${field.key}.${index}.${sub.key}`}
                        label={sub.label}
                        value={typeof subValue === "string" ? subValue : null}
                        onChange={(next) => updateItem(index, sub.key, next)}
                        onEnter={onEnter}
                      />
                    </div>
                  );
                }
                return (
                  <div key={sub.key}>
                    <p className="mb-1.5 text-[13px] font-medium text-[var(--text)]">{sub.label}</p>
                    <NumberWithUnit
                      id={`${field.key}.${index}.${sub.key}`}
                      label={sub.label}
                      value={subValue}
                      unit={sub.unit}
                      min={sub.min}
                      max={sub.max}
                      step={sub.step}
                      onChange={(next) => updateItem(index, sub.key, next)}
                      onEnter={onEnter}
                    />
                  </div>
                );
              })}
            </div>
          ))}
          {isArray && items.length < max && (
            <button
              type="button"
              onClick={addItem}
              className="flex min-h-[44px] items-center gap-1.5 rounded border border-[var(--border)] px-3 text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus size={14} /> Add {field.label.toLowerCase()}
            </button>
          )}
        </div>
      </FieldShell>
    );
  }

  if (field.kind === "boolean") {
    return (
      <FieldShell
        label={field.label}
        q={field.q}
        unit={field.unit}
        required={field.required}
        autoTag={derivedTag}
        helpText={field.helpText}
        error={error}
        instruction={RADIO_INSTRUCTION}
        conditional={conditional}
      >
        <OptionRadio
          name={field.key}
          label={field.label}
          options={[
            { value: "Yes", label: "Yes" },
            { value: "No", label: "No" },
          ]}
          value={value === null || value === undefined ? null : value ? "Yes" : "No"}
          stacked={false}
          disabled={disabled}
          onChange={(next) => onChange(field.key, next === "Yes")}
          onKeyDown={() => {}}
        />
      </FieldShell>
    );
  }

  if (field.kind === "radio" || field.kind === "select") {
    if (field.kind === "select" && !field.searchable) {
      return (
        <FieldShell
          label={field.label}
          q={field.q}
          unit={field.unit}
          required={field.required}
          autoTag={derivedTag}
          helpText={field.helpText}
          error={error}
          tag="Dropdown"
          conditional={conditional}
        >
          <select
            id={fieldId}
            aria-label={field.label}
            aria-invalid={Boolean(error)}
            value={(value as string) ?? ""}
            onChange={(event) => onChange(field.key, event.target.value || null)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onEnter?.(event.shiftKey);
            }}
            disabled={disabled}
            className={`w-full min-h-[44px] max-w-[560px] rounded border bg-[var(--bg)] px-3 py-2 ${
              error ? "border-[var(--error)]" : "border-[var(--border)]"
            } focus:border-[var(--accent)] focus:bg-[var(--focus-tint)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]`}
          >
            <option value="">- select -</option>
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </FieldShell>
      );
    }
    return (
      <FieldShell
        label={field.label}
        q={field.q}
        unit={field.unit}
        required={field.required}
        autoTag={derivedTag}
        helpText={field.helpText}
        error={error}
        instruction={RADIO_INSTRUCTION}
        conditional={conditional}
      >
        <OptionRadio
          name={field.key}
          label={field.label}
          options={field.options ?? []}
          value={value as string | number | null}
          stacked={field.stacked}
          autoTag={derivedTag}
          disabled={disabled}
          onChange={(next) => onChange(field.key, next)}
          onKeyDown={() => {}}
        />
      </FieldShell>
    );
  }

  if (field.kind === "checkbox") {
    return (
      <FieldShell
        label={field.label}
        q={field.q}
        unit={field.unit}
        required={field.required}
        helpText={field.helpText}
        error={error}
        instruction={CHECKBOX_INSTRUCTION}
        conditional={conditional}
      >
        <OptionCheckbox
          name={field.key}
          label={field.label}
          options={field.options ?? []}
          values={(value as string[]) ?? []}
          exclusiveOption={field.exclusiveOption}
          onChange={(next) => onChange(field.key, next)}
          otherText={otherValue ?? ""}
          onOtherChange={onOtherChange ? (text) => onOtherChange(`${field.key}Other`, text) : undefined}
          disabled={disabled}
          error={error}
          helpText={field.helpText}
          required={field.required}
        />
      </FieldShell>
    );
  }

  if (field.kind === "number") {
    return (
      <FieldShell
        label={field.label}
        q={field.q}
        unit={field.unit}
        required={field.required}
        autoTag={derivedTag}
        helpText={field.helpText}
        error={error}
        conditional={conditional}
      >
        <NumberWithUnit
          id={fieldId}
          label={field.label}
          value={value as number | null}
          unit={field.unit}
          min={field.min}
          max={field.max}
          step={field.step}
          error={undefined}
          disabled={disabled}
          onChange={(next) => onChange(field.key, next)}
          onEnter={onEnter}
        />
      </FieldShell>
    );
  }

  if (field.kind === "date") {
    return (
      <FieldShell
        label={field.label}
        q={field.q}
        unit={field.unit}
        required={field.required}
        helpText={field.helpText}
        error={error}
        conditional={conditional}
      >
        <DateWithToday
          id={fieldId}
          label={field.label}
          value={(value as string | null) ?? null}
          error={undefined}
          onChange={(next) => onChange(field.key, next)}
          onEnter={onEnter}
        />
      </FieldShell>
    );
  }

  if (field.kind === "longtext") {
    return (
      <FieldShell
        label={field.label}
        q={field.q}
        unit={field.unit}
        required={field.required}
        helpText={field.helpText}
        error={error}
        conditional={conditional}
      >
        <textarea
          id={fieldId}
          aria-label={field.label}
          aria-invalid={Boolean(error)}
          value={(value as string) ?? ""}
          onChange={(event) => onChange(field.key, event.target.value)}
          rows={3}
          disabled={disabled}
          className={`w-full max-w-[560px] border-0 border-b bg-transparent px-1 py-2 ${
            error ? "border-[var(--error)]" : "border-[var(--border)]"
          } focus:border-[var(--accent)] focus:shadow-none focus:outline-none`}
        />
      </FieldShell>
    );
  }

  return (
    <FieldShell
      label={field.label}
      q={field.q}
      unit={field.unit}
      required={field.required}
      helpText={field.helpText}
      error={error}
      conditional={conditional}
    >
      <input
        id={fieldId}
        type="text"
        aria-label={field.label}
        aria-invalid={Boolean(error)}
        value={(value as string) ?? ""}
        onChange={(event) => onChange(field.key, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onEnter?.(event.shiftKey);
        }}
        disabled={disabled}
        className={`w-full max-w-[560px] border-0 border-b bg-transparent px-1 py-2 ${
          error ? "border-[var(--error)]" : "border-[var(--border)]"
        } focus:border-[var(--accent)] focus:shadow-none focus:outline-none`}
      />
    </FieldShell>
  );
}