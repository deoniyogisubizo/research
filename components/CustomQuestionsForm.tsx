"use client";

import type { CustomQuestion } from "@/lib/custom-questions";
import { OTHER_OPTION, customOtherKey } from "@/lib/custom-questions";
import { FieldShell } from "./FieldRenderer";
import { OptionRadio } from "./OptionRadio";
import { OptionCheckbox } from "./OptionCheckbox";

interface CustomQuestionsFormProps {
  questions: CustomQuestion[];
  answers: Record<string, unknown>;
  errors?: Record<string, string>;
  disabled?: boolean;
  onChange?: (key: string, value: unknown) => void;
}

export function CustomQuestionsForm({
  questions,
  answers,
  errors = {},
  disabled = false,
  onChange,
}: CustomQuestionsFormProps) {
  if (questions.length === 0) {
    return (
      <p className="rounded border border-dashed border-[var(--border)] px-3 py-4 text-[var(--text-muted)]">
        No custom questions configured yet.
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {questions.map((question) => (
        <CustomQuestionField
          key={question.id}
          question={question}
          value={answers[question.id]}
          otherValue={answers[customOtherKey(question.id)]}
          error={errors[question.id]}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </div>
  );
}

export function CustomQuestionField({
  question,
  value,
  otherValue,
  error,
  disabled,
  onChange,
}: {
  question: CustomQuestion;
  value: unknown;
  otherValue: unknown;
  error?: string;
  disabled: boolean;
  onChange?: (key: string, value: unknown) => void;
}) {
  const wide = question.type !== "short_text";
  const update = (next: unknown) => onChange?.(question.id, next);
  const updateOther = (next: string) => onChange?.(customOtherKey(question.id), next);
  const otherText = typeof otherValue === "string" ? otherValue : "";

  const radioInstruction = "Mark only one oval.";
  const checkboxInstruction = "Check all that apply.";

  return (
    <FieldShell
      label={question.label}
      required={question.required}
      helpText={question.helpText}
      error={error}
      wide={wide}
      instruction={question.type === "radio" ? radioInstruction : question.type === "checkbox" ? checkboxInstruction : undefined}
    >
      {question.type === "short_text" && (
        <input
          type="text"
          aria-label={question.label}
          aria-invalid={Boolean(error)}
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => update(event.target.value)}
          placeholder="Your answer"
          maxLength={10_000}
          className={`w-full min-h-[44px] max-w-[560px] border-0 border-b bg-transparent px-1 py-2 ${
            error ? "border-[var(--error)]" : "border-[var(--border)]"
          } focus:border-[var(--accent)] focus:shadow-none focus:outline-none`}
        />
      )}

      {question.type === "paragraph" && (
        <textarea
          aria-label={question.label}
          aria-invalid={Boolean(error)}
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => update(event.target.value)}
          rows={4}
          placeholder="Your answer"
          maxLength={10_000}
          className={`w-full min-h-[44px] max-w-[560px] border-0 border-b bg-transparent px-1 py-2 ${
            error ? "border-[var(--error)]" : "border-[var(--border)]"
          } focus:border-[var(--accent)] focus:shadow-none focus:outline-none`}
        />
      )}

      {question.type === "dropdown" && (
        <div>
          <select
            aria-label={question.label}
            aria-invalid={Boolean(error)}
            disabled={disabled}
            value={typeof value === "string" ? value : ""}
            onChange={(event) => update(event.target.value || null)}
            className={`min-h-[44px] w-full max-w-[560px] rounded border bg-[var(--bg)] px-3 py-2 ${
              error ? "border-[var(--error)]" : "border-[var(--border)]"
            } focus:border-[var(--accent)] focus:bg-[var(--focus-tint)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]`}
          >
            <option value="">- select -</option>
            {question.options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
            {question.allowOther && <option value={OTHER_OPTION}>Other</option>}
          </select>
          {value === OTHER_OPTION && (
            <input
              type="text"
              aria-label={`${question.label} - other`}
              aria-invalid={Boolean(error)}
              disabled={disabled}
              value={otherText}
              onChange={(event) => updateOther(event.target.value)}
              placeholder="Please specify"
              className="mt-1 w-full max-w-[560px] border-0 border-b border-[var(--border)] bg-transparent px-1 py-2 focus:border-[var(--accent)] focus:shadow-none focus:outline-none"
            />
          )}
        </div>
      )}

      {question.type === "radio" && (
        <OptionRadio
          name={`custom-${question.id}`}
          label={question.label}
          options={question.options.map((opt) => ({ value: opt, label: opt }))}
          value={value as string | number | null}
          stacked={true}
          disabled={disabled}
          error={error}
          helpText={question.helpText}
          required={question.required}
          onChange={(next) => update(next)}
          onKeyDown={() => {}}
        />
      )}

      {question.type === "checkbox" && (
        <OptionCheckbox
          name={`custom-${question.id}`}
          label={question.label}
          options={question.options.map((opt) => ({ value: opt, label: opt }))}
          values={Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []}
          onChange={(next) => update(next)}
          otherText={otherText}
          onOtherChange={updateOther}
          disabled={disabled}
          error={error}
          helpText={question.helpText}
          required={question.required}
        />
      )}
    </FieldShell>
  );
}