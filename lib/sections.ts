// Section status computation and date integrity rules.

import { SECTION_MAP, getSection } from "@/config/fields";
import { COMPLETION_SECTIONS } from "@/config/types";
import type { SectionId } from "@/config/types";
import { isFieldVisible } from "./rules";
import { isBefore } from "./dates";

export type SectionStatus = "not_started" | "in_progress" | "complete";

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

export function sectionValues(sectionId: SectionId, data: Record<string, any>): Record<string, any> {
  const section = getSection(sectionId);
  if (!section) return {};
  return (data?.[section.dataKey] ?? {}) as Record<string, any>;
}

/** Required-field rules per section, including the S5 "pasp or trv" rule. */
export function missingRequiredFields(
  sectionId: SectionId,
  data: Record<string, any>,
): string[] {
  const section = getSection(sectionId);
  if (!section) return [];
  const values = sectionValues(sectionId, data);
  const missing: string[] = [];
  for (const field of section.fields) {
    if (!field.required) continue;
    if (!isFieldVisible(field, { ...values, ...data })) continue;
    if (!hasValue(values[field.key])) missing.push(field.label);
  }
  if (sectionId === "s5") {
    const pasp = values.pasp;
    const trv = values.trv;
    if (!hasValue(pasp) && !hasValue(trv)) missing.push("PASP or TRV");
    if (!hasValue(values.phSeverity)) missing.push("Pulmonary Hypertension Severity Classification");
  }
  return missing;
}

export function sectionHasAnyValue(sectionId: SectionId, data: Record<string, any>): boolean {
  const values = sectionValues(sectionId, data);
  return Object.values(values).some(hasValue);
}

export function computeSectionStatus(
  sectionId: SectionId,
  data: Record<string, any>,
): SectionStatus {
  const missing = missingRequiredFields(sectionId, data);
  const anyValue = sectionHasAnyValue(sectionId, data);
  if (missing.length > 0) {
    return anyValue ? "in_progress" : "not_started";
  }
  // All required fields are present. Sections without required fields count as
  // complete as soon as anything was entered, so clerks can move on with
  // partial data; an untouched section stays not_started.
  return anyValue || hasRequiredFields(sectionId) ? "complete" : "not_started";
}

function hasRequiredFields(sectionId: SectionId): boolean {
  const section = getSection(sectionId);
  if (!section) return false;
  return section.fields.some((f) => f.required) || sectionId === "s5";
}

export function computeSectionStatuses(
  data: Record<string, any>,
): Record<SectionId, SectionStatus> {
  const result = {} as Record<SectionId, SectionStatus>;
  for (const id of Object.keys(SECTION_MAP) as SectionId[]) {
    result[id] = computeSectionStatus(id, data);
  }
  return result;
}

export function isRecordComplete(data: Record<string, any>): boolean {
  return COMPLETION_SECTIONS.every((id) => computeSectionStatus(id, data) === "complete");
}

export function countCompleteSections(data: Record<string, any>): number {
  return COMPLETION_SECTIONS.filter((id) => computeSectionStatus(id, data) === "complete").length;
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