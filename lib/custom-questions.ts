// Custom questions configured by an admin in Settings (or straight from the
// "Add question in this section" button on a record). Each question targets one
// section: a numbered section, identification, or the "Additional questions"
// section. Types and helpers are shared by the builder UI, the data-entry
// renderer, the API and the server-side validation layer.

import { SECTION_IDS, type SectionId } from "@/config/types";

export const CUSTOM_QUESTION_TYPES = [
  "short_text",
  "paragraph",
  "radio",
  "checkbox",
  "dropdown",
] as const;

export type CustomQuestionType = (typeof CUSTOM_QUESTION_TYPES)[number];

export interface CustomQuestion {
  id: string;
  label: string;
  helpText: string;
  type: CustomQuestionType;
  required: boolean;
  order: number;
  options: string[];
  /** Radio/checkbox only: adds an "Other" option with a free-text field. */
  allowOther?: boolean;
  /** Section the question is rendered in; defaults to the additional section. */
  section: SectionId;
}

/** Sentinel stored in an answer when the "Other" option is selected. */
export const OTHER_OPTION = "__other__";

export const CUSTOM_SECTION_ID = "custom";

/** Section a question is rendered in; unknown values fall back to "custom". */
export function sectionOf(question: Pick<CustomQuestion, "section">): SectionId {
  return SECTION_IDS.includes(question.section) ? question.section : CUSTOM_SECTION_ID;
}

/** Questions targeted at one section (the additional section gets its own). */
export function questionsForSection(questions: CustomQuestion[], sectionId: SectionId): CustomQuestion[] {
  return questions.filter((question) => sectionOf(question) === sectionId);
}

const SAFE_ANSWER_KEY = /^[A-Za-z0-9_-]+$/;

export function isChoiceQuestion(type: CustomQuestionType): boolean {
  return type === "radio" || type === "checkbox" || type === "dropdown";
}

/**
 * Keeps only values the custom form can produce (text or a list of text). This
 * also protects the field-level Mongo updates: keys are used in `$set` paths,
 * so dots and `$` prefixes must never reach the database.
 */
export function sanitizeCustomAnswers(raw: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (!SAFE_ANSWER_KEY.test(key)) continue;
    if (value === null) {
      cleaned[key] = null;
    } else if (typeof value === "string") {
      cleaned[key] = value.slice(0, 10_000);
    } else if (Array.isArray(value)) {
      cleaned[key] = value
        .filter((entry): entry is string => typeof entry === "string")
        .slice(0, 100)
        .map((entry) => entry.slice(0, 500));
    }
  }
  return cleaned;
}

export function customOtherKey(questionId: string): string {
  return `${questionId}__other`;
}

export function isEmptyAnswer(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function otherSelected(question: CustomQuestion, value: unknown): boolean {
  if (!question.allowOther) return false;
  if (question.type === "checkbox") {
    return Array.isArray(value) && value.includes(OTHER_OPTION);
  }
  return value === OTHER_OPTION;
}

/** Required/format rules for the saved answers of one record. */
export function validateCustomAnswers(
  questions: CustomQuestion[],
  answers: Record<string, unknown> | null | undefined,
): { success: boolean; issues: Record<string, string> } {
  const issues: Record<string, string> = {};
  const values = answers ?? {};

  for (const question of questions) {
    const raw = values[question.id];
    const allowed = question.allowOther ? [...question.options, OTHER_OPTION] : question.options;

    if (question.type === "checkbox") {
      const selected = Array.isArray(raw)
        ? raw.filter((value): value is string => typeof value === "string")
        : [];
      if (question.required && selected.length === 0) {
        issues[question.id] = `${question.label} is required.`;
        continue;
      }
      if (selected.some((value) => !allowed.includes(value))) {
        issues[question.id] = `${question.label} contains an option that is no longer available.`;
        continue;
      }
    } else if (question.type === "radio" || question.type === "dropdown") {
      const selected = typeof raw === "string" ? raw.trim() : "";
      if (question.required && !selected) {
        issues[question.id] = `${question.label} is required.`;
        continue;
      }
      if (selected && !allowed.includes(selected)) {
        issues[question.id] = `${question.label} contains an option that is no longer available.`;
        continue;
      }
    } else {
      const text = typeof raw === "string" ? raw.trim() : "";
      if (question.required && !text) {
        issues[question.id] = `${question.label} is required.`;
      }
      continue;
    }

    if (otherSelected(question, raw)) {
      const other = values[customOtherKey(question.id)];
      if (typeof other !== "string" || !other.trim()) {
        issues[question.id] = `Please specify the "Other" answer for ${question.label}.`;
      }
    }
  }

  return { success: Object.keys(issues).length === 0, issues };
}

export function customQuestionHasAnswer(
  question: CustomQuestion,
  answers: Record<string, unknown> | null | undefined,
): boolean {
  const raw = answers?.[question.id];
  if (isEmptyAnswer(raw)) return false;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

/** Section status for the dynamic "Additional questions" section. */
export function customQuestionStatus(
  questions: CustomQuestion[],
  answers: Record<string, unknown> | null | undefined,
): "not_started" | "in_progress" | "complete" {
  if (questions.length === 0) return "not_started";
  const anyValue = questions.some((question) => customQuestionHasAnswer(question, answers));
  const validation = validateCustomAnswers(questions, answers);
  if (!validation.success) return anyValue ? "in_progress" : "not_started";
  return anyValue || questions.some((question) => question.required) ? "complete" : "not_started";
}

/** Cleans settings read from the database / supplied by the server. */
export function normalizeCustomQuestions(raw: unknown): CustomQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => normalizeCustomQuestion(item, index))
    .sort((a, b) => a.order - b.order);
}

function normalizeCustomQuestion(item: unknown, index: number): CustomQuestion {
  const source = (item ?? {}) as Record<string, any>;
  const type = CUSTOM_QUESTION_TYPES.includes(source.type) ? (source.type as CustomQuestionType) : "short_text";
  const options = Array.isArray(source.options)
    ? source.options.map((option: unknown) => String(option).trim()).filter(Boolean)
    : [];
  return {
    id: String(source.id ?? `q_${index + 1}`),
    label: String(source.label ?? "").trim(),
    helpText: String(source.helpText ?? "").trim(),
    type,
    required: Boolean(source.required),
    order: Number.isFinite(source.order) ? Number(source.order) : index,
    options: isChoiceQuestion(type) ? options : [],
    allowOther: Boolean(source.allowOther) && (type === "radio" || type === "checkbox"),
    section: SECTION_IDS.includes(source.section) ? source.section : CUSTOM_SECTION_ID,
  };
}
