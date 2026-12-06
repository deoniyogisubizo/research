"use client";

// Google-Forms-style builder for the custom questions that appear in the
// "Additional questions" section of every record. Questions are edited locally
// and saved as one ordered JSON list.

import { useEffect, useRef, useState } from "react";
import {
  AlignLeft,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleDot,
  Copy,
  Eye,
  EyeOff,
  ListFilter,
  Loader2,
  Plus,
  Save,
  SquareCheck,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  CUSTOM_QUESTION_TYPES,
  isChoiceQuestion,
  normalizeCustomQuestions,
} from "@/lib/custom-questions";
import { CheckboxIcon } from "./CheckboxIcon";
import {
  type CustomQuestion,
  type CustomQuestionType,
} from "@/lib/custom-questions";
import { SECTIONS } from "@/config/fields";
import type { SectionId } from "@/config/types";
import { randomUUID } from "@/lib/offline/uuid";
import { CustomQuestionsForm } from "./CustomQuestionsForm";

const SECTION_OPTIONS: { value: SectionId; label: string }[] = [
  ...SECTIONS.map((section) => ({
    value: section.id,
    label: section.num ? `S${section.num}. ${section.title}` : section.title,
  })),
];

function sectionLabel(sectionId: SectionId): string {
  return SECTION_OPTIONS.find((option) => option.value === sectionId)?.label ?? sectionId;
}

const TYPE_META: Record<
  CustomQuestionType,
  { label: string; icon: typeof Type; preview: string }
> = {
  short_text: { label: "Short answer", icon: Type, preview: "Single-line text input" },
  paragraph: { label: "Paragraph", icon: AlignLeft, preview: "Multi-line text area" },
  radio: { label: "Multiple choice", icon: CircleDot, preview: "Pick exactly one option" },
  checkbox: { label: "Checkboxes", icon: SquareCheck, preview: "Pick one or more options" },
  dropdown: { label: "Dropdown", icon: ListFilter, preview: "Choose from a collapsible list" },
};

interface BuilderError {
  label?: string;
  options?: string;
}

interface FormBuilderProps {
  initialQuestions: CustomQuestion[];
}

export function FormBuilder({ initialQuestions }: FormBuilderProps) {
  const [questions, setQuestions] = useState<CustomQuestion[]>(() =>
    initialQuestions.map((question, index) => ({ ...question, order: index })),
  );
  const [errors, setErrors] = useState<Record<string, BuilderError>>({});
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, unknown>>({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const showToast = (kind: "success" | "error", text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  };

  const commit = (next: CustomQuestion[]) => {
    setQuestions(next.map((question, index) => ({ ...question, order: index })));
    setDirty(true);
  };

  const updateQuestion = (id: string, patch: Partial<CustomQuestion>) => {
    setErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    commit(questions.map((question) => (question.id === id ? { ...question, ...patch } : question)));
  };

  const addQuestion = () => {
    const question: CustomQuestion = {
      id: `q_${randomUUID()}`,
      label: "",
      helpText: "",
      type: "short_text",
      required: false,
      order: questions.length,
      options: [],
      allowOther: false,
      section: "custom",
    };
    commit([...questions, question]);
    window.setTimeout(() => {
      document.getElementById(`question-${question.id}`)?.scrollIntoView({ block: "center" });
    }, 0);
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };

  const duplicateQuestion = (index: number) => {
    const source = questions[index];
    const duplicate: CustomQuestion = {
      ...source,
      id: `q_${randomUUID()}`,
      options: [...source.options],
    };
    const next = [...questions];
    next.splice(index + 1, 0, duplicate);
    commit(next);
  };

  const deleteQuestion = (id: string) => {
    commit(questions.filter((question) => question.id !== id));
  };

  const changeType = (question: CustomQuestion, type: CustomQuestionType) => {
    const patch: Partial<CustomQuestion> = { type };
    if (isChoiceQuestion(type) && question.options.length === 0) {
      patch.options = ["Option 1", "Option 2"];
    }
    if (type !== "radio" && type !== "checkbox") patch.allowOther = false;
    updateQuestion(question.id, patch);
  };

  const updateOption = (question: CustomQuestion, index: number, value: string) => {
    const options = [...question.options];
    options[index] = value;
    updateQuestion(question.id, { options });
  };

  const moveOption = (question: CustomQuestion, index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= question.options.length) return;
    const options = [...question.options];
    [options[index], options[target]] = [options[target], options[index]];
    updateQuestion(question.id, { options });
  };

  const addOption = (question: CustomQuestion) => {
    updateQuestion(question.id, { options: [...question.options, `Option ${question.options.length + 1}`] });
  };

  const removeOption = (question: CustomQuestion, index: number) => {
    updateQuestion(question.id, { options: question.options.filter((_, i) => i !== index) });
  };

  const validate = (): Record<string, BuilderError> => {
    const next: Record<string, BuilderError> = {};
    for (const question of questions) {
      const error: BuilderError = {};
      if (!question.label.trim()) error.label = "Question title is required.";
      if (isChoiceQuestion(question.type)) {
        const options = question.options.map((option) => option.trim());
        if (options.length === 0) error.options = "Add at least one option.";
        else if (options.some((option) => !option)) error.options = "Option text cannot be empty.";
        else if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
          error.options = "Options must be unique.";
        }
      }
      if (error.label || error.options) next[question.id] = error;
    }
    return next;
  };

  const save = async () => {
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      showToast("error", "Fix the highlighted questions before saving.");
      const first = document.querySelector("[data-builder-error='true']");
      first?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }

    setSaving(true);
    try {
      const payload = questions.map((question, index) => ({
        id: question.id,
        label: question.label.trim(),
        helpText: question.helpText.trim(),
        type: question.type,
        required: question.required,
        order: index,
        options: isChoiceQuestion(question.type)
          ? question.options.map((option) => option.trim())
          : [],
        allowOther: question.allowOther,
        section: question.section ?? "custom",
      }));
      const response = await fetch("/api/form-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions: payload }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        showToast("error", body.error ?? "Could not save form settings.");
        return;
      }
      setQuestions(normalizeCustomQuestions(body.questions));
      setDirty(false);
      showToast("success", "Form settings saved. Clerks will see the updated questions.");
    } catch {
      showToast("error", "Could not save form settings. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Form settings / Manage questions</h2>
          <p className="text-muted">
            Add, edit and reorder custom questions. They appear under &quot;Additional questions&quot; in every
            patient record.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((open) => !open)}
            className="flex min-h-[44px] items-center gap-1.5 rounded border border-border px-3 text-muted hover:border-accent hover:text-accent lg:hidden"
          >
            {previewOpen ? <EyeOff size={16} /> : <Eye size={16} />}
            {previewOpen ? "Hide preview" : "Preview form"}
          </button>
          <button
            type="button"
            onClick={addQuestion}
            className="flex min-h-[44px] items-center gap-1.5 rounded bg-accent px-3 font-medium text-bg"
          >
            <Plus size={16} /> Add new question
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-3">
          {questions.length === 0 && (
            <div className="rounded-card border border-dashed border-border bg-surface p-8 text-center">
              <p className="font-medium">No custom questions yet</p>
              <p className="mt-1 text-muted">
                Click &quot;Add new question&quot; to build the extra questions for your data-entry form.
              </p>
              <button
                type="button"
                onClick={addQuestion}
                className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded border border-accent px-4 text-accent hover:bg-focus-tint"
              >
                <Plus size={16} /> Add your first question
              </button>
            </div>
          )}

          {questions.map((question, index) => {
            const meta = TYPE_META[question.type];
            const Icon = meta.icon;
            const error = errors[question.id];
            return (
              <article
                key={question.id}
                id={`question-${question.id}`}
                data-builder-error={error ? "true" : undefined}
                className={`rounded-card border bg-surface p-4 shadow-sm transition-all focus-within:border-accent ${
                  error ? "border-error" : "border-border"
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted">
                    Question {index + 1}
                    <span className="rounded border border-border px-1.5 py-0.5 text-[10px] normal-case tracking-normal text-muted">
                      {sectionLabel(question.section)}
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Move question up"
                      title="Move up"
                      disabled={index === 0}
                      onClick={() => moveQuestion(index, -1)}
                      className="flex h-9 w-9 items-center justify-center rounded border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="Move question down"
                      title="Move down"
                      disabled={index === questions.length - 1}
                      onClick={() => moveQuestion(index, 1)}
                      className="flex h-9 w-9 items-center justify-center rounded border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                </div>

                <label className="block">
                  <span className="sr-only">Question title</span>
                  <input
                    value={question.label}
                    onChange={(event) => updateQuestion(question.id, { label: event.target.value })}
                    placeholder="Question title"
                    maxLength={500}
                    className={`w-full rounded border bg-bg px-3 py-2 text-base font-medium ${
                      error?.label ? "border-error" : "border-border"
                    }`}
                  />
                </label>
                {error?.label && <p className="mt-1 text-error">{error.label}</p>}

                <label className="mt-2 block">
                  <span className="sr-only">Help text</span>
                  <input
                    value={question.helpText}
                    onChange={(event) => updateQuestion(question.id, { helpText: event.target.value })}
                    placeholder="Help text / description (optional)"
                    maxLength={500}
                    className="w-full rounded border border-border bg-bg px-3 py-1.5 text-muted"
                  />
                </label>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="block">
                    <span className="mb-1 block text-muted">Question type</span>
                    <div className="relative flex items-center">
                      <Icon
                        size={16}
                        aria-hidden
                        className="pointer-events-none absolute left-2.5 text-muted"
                      />
                      <select
                        value={question.type}
                        onChange={(event) => changeType(question, event.target.value as CustomQuestionType)}
                        className="min-h-[44px] rounded border border-border bg-bg pl-9 pr-8"
                      >
                        {CUSTOM_QUESTION_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {TYPE_META[type].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-muted">Shows in section</span>
                    <select
                      value={question.section}
                      onChange={(event) =>
                        updateQuestion(question.id, { section: event.target.value as SectionId })
                      }
                      className="min-h-[44px] rounded border border-border bg-bg px-2"
                    >
                      {SECTION_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-muted">{meta.preview}</p>
                </div>

                {isChoiceQuestion(question.type) && (
                  <div className="mt-3 rounded border border-border bg-bg p-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="text-muted">Options</p>
                      {error?.options && (
                        <p data-builder-error="true" className="text-error">
                          {error.options}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1">
                      {question.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="flex items-center gap-1">
                          <span className="w-4 shrink-0 font-mono text-xs text-muted">
                            {optionIndex + 1}.
                          </span>
                          <input
                            value={option}
                            onChange={(event) => updateOption(question, optionIndex, event.target.value)}
                            placeholder={`Option ${optionIndex + 1}`}
                            maxLength={200}
                            aria-label={`Option ${optionIndex + 1}`}
                            className={`min-h-[36px] w-full rounded border bg-surface px-2 py-1 ${
                              error?.options ? "border-error" : "border-border"
                            }`}
                          />
                          <button
                            type="button"
                            aria-label={`Move option ${optionIndex + 1} up`}
                            title="Move option up"
                            disabled={optionIndex === 0}
                            onClick={() => moveOption(question, optionIndex, -1)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-muted hover:text-accent disabled:opacity-30"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move option ${optionIndex + 1} down`}
                            title="Move option down"
                            disabled={optionIndex === question.options.length - 1}
                            onClick={() => moveOption(question, optionIndex, 1)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-muted hover:text-accent disabled:opacity-30"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove option ${optionIndex + 1}`}
                            title="Remove option"
                            onClick={() => removeOption(question, optionIndex)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-muted hover:text-error"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => addOption(question)}
                      className="mt-2 flex min-h-[36px] items-center gap-1 rounded border border-border px-2 text-muted hover:border-accent hover:text-accent"
                    >
                      <Plus size={14} /> Add option
                    </button>
                  </div>
                )}

                {(question.type === "radio" || question.type === "checkbox") && (
                  <label className="relative flex min-h-[44px] cursor-pointer items-start gap-3 rounded border px-3 py-2 transition-colors hover:border-[var(--accent)]">
                    <input
                      type="checkbox"
                      checked={Boolean(question.allowOther)}
                      onChange={(event) =>
                        updateQuestion(question.id, { allowOther: event.target.checked })
                      }
                      className="peer sr-only"
                    />
                    <CheckboxIcon checked={Boolean(question.allowOther)} />
                    <span className="mt-0.5">Add &quot;Other&quot; option with a free-text field</span>
                  </label>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={question.required}
                      aria-label={`Mark "${question.label || "question"}" required`}
                      onClick={() => updateQuestion(question.id, { required: !question.required })}
                      className={`relative h-6 w-11 rounded-full transition-colors ${
                        question.required ? "bg-accent" : "bg-border"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          question.required ? "translate-x-[22px]" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                    <span>Required</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => duplicateQuestion(index)}
                      className="flex min-h-[36px] items-center gap-1 rounded border border-border px-2 text-muted hover:border-accent hover:text-accent"
                    >
                      <Copy size={14} /> Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteQuestion(question.id)}
                      className="flex min-h-[36px] items-center gap-1 rounded border border-border px-2 text-muted hover:border-error hover:text-error"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {questions.length > 0 && (
            <button
              type="button"
              onClick={addQuestion}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-card border border-dashed border-border bg-surface px-3 text-muted hover:border-accent hover:text-accent"
            >
              <Plus size={16} /> Add new question
            </button>
          )}
        </div>

        <aside className={`min-w-0 ${previewOpen ? "block" : "hidden"} lg:block`}>
          <div className="rounded-card border border-border bg-surface p-4 lg:sticky lg:top-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">Live preview</h3>
              <span className="rounded border border-border px-1.5 text-[10px] uppercase tracking-wide text-muted">
                Additional questions
              </span>
            </div>
            <p className="mt-1 text-muted">
              This is how the questions render for clerks in the data-entry form.
            </p>
            <div className="mt-3">
              <CustomQuestionsForm
                questions={questions}
                answers={previewAnswers}
                onChange={(key, value) =>
                  setPreviewAnswers((prev) => ({ ...prev, [key]: value }))
                }
              />
            </div>
          </div>
        </aside>
      </div>

      <div className="sticky bottom-0 z-20 mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-bg py-3">
        <span className={dirty ? "text-muted" : "text-success"}>
          {dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex min-h-[44px] items-center gap-1.5 rounded bg-accent px-4 font-medium text-bg disabled:opacity-60"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {saving ? "Saving..." : "Save form settings"}
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 right-4 z-50 flex max-w-sm items-start gap-2 rounded-card border bg-surface px-3 py-2 shadow-lg ${
            toast.kind === "success" ? "border-success text-success" : "border-error text-error"
          }`}
        >
          {toast.kind === "success" ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          ) : (
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
