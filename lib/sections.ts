// Section status computation and date integrity rules.
//
// No field blocks a save: clerks can enter part of a section and come back
// later. The status is purely an indicator:
//   not_started  -> nothing entered
//   in_progress  -> some fields entered
//   complete     -> every field in the section has an answer
//
// Identification and the nine numbered sections are judged on their registry
// fields. The dynamic "Additional questions" section is judged on every custom
// question assigned to it.

import { SECTION_MAP, getSection } from "@/config/fields";
import { COMPLETION_SECTIONS } from "@/config/types";
import type { FieldDef, SectionId } from "@/config/types";
import { isFieldVisible } from "./rules";
import { isBefore } from "./dates";
import {
  OTHER_OPTION,
  customQuestionHasAnswer,
  customQuestionStatus,
  questionsForSection,
  type CustomQuestion,
} from "./custom-questions";

export type SectionStatus = "not_started" | "in_progress" | "complete";

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "boolean") return true;
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

/** True when one registry field has a complete answer. */
export function fieldHasValue(field: FieldDef, values: Record<string, any>): boolean {
  const value = values?.[field.key];

  if (field.kind === "group") {
    if (!value || typeof value !== "object" || value instanceof Date) return false;
    if (Array.isArray(value)) {
      // Array groups (e.g. repeated valve rows) count only when at least one
      // row exists and every saved row is fully answered.
      return (
        value.length > 0 &&
        value.every(
          (item) =>
            Boolean(item) &&
            typeof item === "object" &&
            (field.subFields ?? []).every((sub) =>
              fieldHasValue(sub, item as Record<string, any>),
            ),
        )
      );
    }
    return (field.subFields ?? []).every((sub) =>
      fieldHasValue(sub, value as Record<string, any>),
    );
  }

  // false is a real answer ("No"), so only null/undefined count as empty.
  if (field.kind === "boolean") return typeof value === "boolean";

  if (field.kind === "date") {
    return value instanceof Date ? !Number.isNaN(value.getTime()) : hasValue(value);
  }

  if (field.kind === "checkbox") {
    const selected = Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "")
      : [];
    if (selected.length === 0) return false;
    if (field.other && selected.includes(OTHER_OPTION)) {
      return hasValue(values?.[`${field.key}Other`]);
    }
    return true;
  }

  if (field.kind === "number") {
    if (typeof value === "number") return Number.isFinite(value);
    return hasValue(value);
  }

  // text / longtext / radio / select
  return hasValue(value);
}

/** True when any part of a field (including a group subfield) was entered. */
function fieldHasAnyValue(field: FieldDef, values: Record<string, any>): boolean {
  const value = values?.[field.key];

  if (field.kind === "group") {
    if (!value || typeof value !== "object" || value instanceof Date) return false;
    if (Array.isArray(value)) {
      return value.some(
        (item) =>
          Boolean(item) &&
          typeof item === "object" &&
          (field.subFields ?? []).some((sub) =>
            fieldHasAnyValue(sub, item as Record<string, any>),
          ),
      );
    }
    return (field.subFields ?? []).some((sub) =>
      fieldHasAnyValue(sub, value as Record<string, any>),
    );
  }

  if (field.kind === "boolean") return typeof value === "boolean";

  if (field.kind === "checkbox") {
    if (
      Array.isArray(value) &&
      value.some((entry) => typeof entry === "string" && entry.trim() !== "")
    ) {
      return true;
    }
  } else if (hasValue(value)) {
    return true;
  }

  return field.other ? hasValue(values?.[`${field.key}Other`]) : false;
}

export function sectionValues(sectionId: SectionId, data: Record<string, any>): Record<string, any> {
  const section = getSection(sectionId);
  if (!section) return {};
  return (data?.[section.dataKey] ?? {}) as Record<string, any>;
}

/**
 * Labels of the fields still empty in a section. For "custom", pass the full
 * question list so every question assigned to that section can be checked.
 */
export function missingSectionFields(
  sectionId: SectionId,
  data: Record<string, any>,
  customQuestions: CustomQuestion[] = [],
): string[] {
  if (sectionId === "custom") {
    return questionsForSection(customQuestions, "custom")
      .filter((question) => !customQuestionHasAnswer(question, data?.custom))
      .map((question) => question.label);
  }

  const section = getSection(sectionId);
  if (!section) return [];
  const values = sectionValues(sectionId, data);
  const visibleData = { ...values, ...data };
  const missing: string[] = [];
  for (const field of section.fields) {
    if (!isFieldVisible(field, visibleData)) continue;
    // S5 accepts either PASP or TRV; they are handled together below.
    if (sectionId === "s5" && (field.key === "pasp" || field.key === "trv")) continue;
    if (!fieldHasValue(field, values)) missing.push(field.label);
  }
  if (sectionId === "s5" && !hasValue(values.pasp) && !hasValue(values.trv)) {
    missing.push("PASP or TRV");
  }
  return missing;
}

export function sectionHasAnyValue(sectionId: SectionId, data: Record<string, any>): boolean {
  if (sectionId === "custom") {
    return Object.values(data?.custom ?? {}).some(hasValue);
  }
  const values = sectionValues(sectionId, data);
  const section = getSection(sectionId);
  if (section?.fields.some((field) => fieldHasAnyValue(field, values))) return true;
  // S9 keeps per-day snapshots beside the flat fields; a saved day counts as
  // an entry even before the flat mirror is rebuilt.
  if (sectionId === "s9") {
    const daily = values.daily;
    return Boolean(daily && typeof daily === "object" && Object.keys(daily as object).length > 0);
  }
  return false;
}

export function computeSectionStatus(
  sectionId: SectionId,
  data: Record<string, any>,
  customQuestions: CustomQuestion[] = [],
): SectionStatus {
  if (sectionId === "custom") {
    return customQuestionStatus(questionsForSection(customQuestions, "custom"), data?.custom);
  }
  if (!sectionHasAnyValue(sectionId, data)) return "not_started";
  return missingSectionFields(sectionId, data).length === 0 ? "complete" : "in_progress";
}

export function computeSectionStatuses(
  data: Record<string, any>,
  customQuestions: CustomQuestion[] = [],
): Record<SectionId, SectionStatus> {
  const result = {} as Record<SectionId, SectionStatus>;
  for (const id of Object.keys(SECTION_MAP) as SectionId[]) {
    result[id] = computeSectionStatus(id, data, customQuestions);
  }
  return result;
}

export function isRecordComplete(
  data: Record<string, any>,
  customQuestions: CustomQuestion[] = [],
): boolean {
  return COMPLETION_SECTIONS.every(
    (id) => computeSectionStatus(id, data, customQuestions) === "complete",
  );
}

export function countCompleteSections(
  data: Record<string, any>,
  customQuestions: CustomQuestion[] = [],
): number {
  return COMPLETION_SECTIONS.filter(
    (id) => computeSectionStatus(id, data, customQuestions) === "complete",
  ).length;
}

/** Human-readable date logic violations. */
export function dateIntegrityErrors(data: Record<string, any>): string[] {
  const errors: string[] = [];
  const s6 = data?.s6_intraop ?? {};
  const s7 = data?.s7_postop ?? {};
  const s8 = data?.s8_discharge ?? {};
  const s9 = data?.s9_followup ?? {};

  if (s6.surgeryDate && s7.icuAdmissionDate && isBefore(s7.icuAdmissionDate, s6.surgeryDate)) {
    errors.push("ICU admission date must be on or after the date of surgery.");
  }
  if (s7.icuAdmissionDate && s7.icuDischargeDate && isBefore(s7.icuDischargeDate, s7.icuAdmissionDate)) {
    errors.push("ICU discharge date must be on or after the ICU admission date.");
  }
  if (s7.icuDischargeDate && s8.hospitalDischargeDate && isBefore(s8.hospitalDischargeDate, s7.icuDischargeDate)) {
    errors.push("Hospital discharge date must be on or after the ICU discharge date.");
  }
  if (s6.surgeryDate && s8.hospitalDeathDate && isBefore(s8.hospitalDeathDate, s6.surgeryDate)) {
    errors.push("Date of hospital death must be on or after the date of surgery.");
  }
  if (s6.surgeryDate && s9.deceasedDate && isBefore(s9.deceasedDate, s6.surgeryDate)) {
    errors.push("Deceased date must be on or after the date of surgery.");
  }
  // Per-day snapshots are checked too, so a bad date cannot hide on a day that
  // is not currently mirrored into the flat fields.
  const daily = s9.daily && typeof s9.daily === "object" ? (s9.daily as Record<string, any>) : {};
  for (const [dayKey, entry] of Object.entries(daily)) {
    const value = entry as Record<string, any>;
    if (!value || typeof value !== "object") continue;
    if (s6.surgeryDate && value.deceasedDate && isBefore(value.deceasedDate, s6.surgeryDate)) {
      errors.push(`Deceased date on ${dayKey} must be on or after the date of surgery.`);
      break;
    }
    if (
      s8.hospitalDischargeDate &&
      value.readmissionDate &&
      isBefore(value.readmissionDate, s8.hospitalDischargeDate)
    ) {
      errors.push(
        `Readmission date on ${dayKey} must be on or after the hospital discharge date.`,
      );
      break;
    }
  }
  return errors;
}