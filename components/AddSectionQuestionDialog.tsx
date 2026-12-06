"use client";

// "Add question in this section" dialog (the button on the record top bar).
// Creates one custom question targeted at the current section and saves it into
// the global question list, so it renders inline in this section for every
// record. Manage or delete it later in Settings -> Form settings.

import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import {
  CUSTOM_QUESTION_TYPES,
  isChoiceQuestion,
  type CustomQuestion,
  type CustomQuestionType,
} from "@/lib/custom-questions";
import { SECTION_MAP } from "@/config/fields";
import type { SectionId } from "@/config/types";
import { randomUUID } from "@/lib/offline/uuid";

const TYPE_LABELS: Record<CustomQuestionType, string> = {
  short_text: "Short answer",
  paragraph: "Paragraph",
  radio: "Multiple choice (one oval)",
  checkbox: "Checkboxes (check all that apply)",
  dropdown: "Dropdown",
};

interface AddSectionQuestionDialogProps {
  open: boolean;
  sectionId: SectionId;
  /** The full saved question list; the new question is appended to it. */
  existingQuestions: CustomQuestion[];
  onClose: () => void;
  /** Called after the question is saved, so the caller can refresh. */
  onSaved: () => void;
}

export function AddSectionQuestionDialog({
  open,
  sectionId,
  existingQuestions,
  onClose,
  onSaved,
}: AddSectionQuestionDialogProps) {
  const [label, setLabel] = useState("");
  const [helpText, setHelpText] = useState("");
  const [type, setType] = useState<CustomQuestionType>("short_text");
  const [options, setOptions] = useState<string[]>(["Option 1", "Option 2"]);
  const [allowOther, setAllowOther] = useState(false);
  const [required, setRequired] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const section = SECTION_MAP[sectionId];
  const sectionName = section ? (section.num ? `S${section.num}. ${section.title}` : section.title) : "this section";

  const chooseType = (next: CustomQuestionType) => {
    setType(next);
    if (isChoiceQuestion(next) && options.length === 0) setOptions(["Option 1", "Option 2"]);
    if (next !== "radio" && next !== "checkbox") setAllowOther(false);
  };

  const save = async () => {
    const trimmedLabel = label.trim();
    const trimmedOptions = options.map((option) => option.trim());
    if (!trimmedLabel) {
      setError("Question title is required.");
      return;
    }
    if (isChoiceQuestion(type)) {
      if (trimmedOptions.length === 0 || trimmedOptions.some((option) => !option)) {
        setError("Add at least one option, and no option may be empty.");
        return;
      }
      if (new Set(trimmedOptions.map((option) => option.toLowerCase())).size !== trimmedOptions.length) {
        setError("Options must be unique.");
        return;
      }
    }
    setError("");
    setSaving(true);
    try {
      const question: CustomQuestion = {
        id: `q_${randomUUID()}`,
        label: trimmedLabel,
        helpText: helpText.trim(),
        type,
        required,
        order: existingQuestions.length,
        options: isChoiceQuestion(type) ? trimmedOptions : [],
        allowOther: allowOther && (type === "radio" || type === "checkbox"),
        section: sectionId,
      };
      const response = await fetch("/api/form-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions: [...existingQuestions, question] }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(body.error ?? "Could not save the question.");
        return;
      }
      onSaved();
      onClose();
      setLabel("");
      setHelpText("");
      setType("short_text");
      setOptions(["Option 1", "Option 2"]);
      setAllowOther(false);
      setRequired(false);
    } catch {
      setError("Could not save the question. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-surface p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-question-title"
      >
        <div className="flex items-start justify-between">
          <h2 id="add-question-title" className="text-lg font-semibold text-[var(--text)]">
            Add question in {sectionName}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-[var(--error)] disabled:opacity-50"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <p className="mt-1 text-[13px] text-muted">
          The question appears at the end of this section in every record. You can edit or remove it in
          Settings → Form settings.
        </p>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="text-[13px] font-medium">Question title</span>
            <input
              type="text"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="e.g. Any additional murmur noted?"
              className="mt-1 w-full min-h-[44px] rounded border border-border bg-bg px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>

          <label className="block">
            <span className="text-[13px] font-medium">Help text (optional)</span>
            <input
              type="text"
              value={helpText}
              onChange={(event) => setHelpText(event.target.value)}
              className="mt-1 w-full min-h-[44px] rounded border border-border bg-bg px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>

          <label className="block">
            <span className="text-[13px] font-medium">Answer type</span>
            <select
              value={type}
              onChange={(event) => chooseType(event.target.value as CustomQuestionType)}
              className="mt-1 w-full min-h-[44px] rounded border border-border bg-bg px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {CUSTOM_QUESTION_TYPES.map((value) => (
                <option key={value} value={value}>
                  {TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>

          {isChoiceQuestion(type) && (
            <div>
              <span className="text-[13px] font-medium">Options</span>
              <div className="mt-1 space-y-2">
                {options.map((option, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={option}
                      onChange={(event) => {
                        const next = [...options];
                        next[index] = event.target.value;
                        setOptions(next);
                      }}
                      className="w-full min-h-[40px] rounded border border-border bg-bg px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setOptions(options.filter((_, i) => i !== index))}
                      className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded border border-border text-muted hover:border-error hover:text-error"
                      aria-label={`Remove option ${index + 1}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setOptions([...options, `Option ${options.length + 1}`])}
                  className="flex min-h-[36px] items-center gap-1 rounded border border-border px-2 text-[13px] text-muted hover:border-accent hover:text-accent"
                >
                  <Plus size={14} /> Add option
                </button>
                {(type === "radio" || type === "checkbox") && (
                  <label className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={allowOther}
                      onChange={(event) => setAllowOther(event.target.checked)}
                      className="h-4 w-4"
                    />
                    Add an &quot;Other&quot; option with a text field
                  </label>
                )}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
              className="h-4 w-4"
            />
            Required before this section can be completed
          </label>
        </div>

        {error && <p className="mt-3 text-[13px] text-[var(--error)]">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex min-h-[44px] items-center rounded border border-border px-4 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="flex min-h-[44px] items-center gap-1.5 rounded bg-accent px-4 font-medium text-bg disabled:opacity-60"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Add question
          </button>
        </div>
      </div>
    </div>
  );
}