// Combined patient schema. Section schemas are generated from the field
// registry; the patient object adds cross-section rules (date logic,
// cross-clamp vs CPB time). The same module runs in the browser and on the
// server.

import { z } from "zod";
import { SECTIONS, getSection } from "@/config/fields";
import type { SectionId } from "@/config/types";
import { buildFieldEntry } from "./fields";
import { dateIntegrityErrors } from "@/lib/sections";
import { hiddenFieldValues } from "@/lib/rules";
import { sanitizeCustomAnswers } from "@/lib/custom-questions";
import { sanitizeFollowupDaily } from "@/lib/s9-followup";

export type SectionSchemas = Record<string, z.ZodObject<any>>;

function buildSectionSchemas(): SectionSchemas {
  const map: SectionSchemas = {};
  for (const section of SECTIONS) {
    const shape: Record<string, z.ZodTypeAny> = {};
    for (const field of section.fields) {
      Object.assign(shape, buildFieldEntry(field));
    }
    // s9 also carries one saved snapshot per follow-up day. Validate the shape
    // of every stored day so a malformed client cannot persist bad values.
    if (section.id === "s9") {
      const entryShape = { ...shape };
      shape.daily = z.record(z.string(), z.object(entryShape).partial()).optional();
    }
    map[section.dataKey] = z.object(shape).partial();
  }
  return map;
}

export const sectionSchemas = buildSectionSchemas();

export const SECTION_KEYS = SECTIONS.map((s) => s.dataKey);

function sectionRefinement(dataKey: string, data: Record<string, any>): Record<string, string> {
  const issues: Record<string, string> = {};
  const section = SECTIONS.find((s) => s.dataKey === dataKey)!;
  const values = (data?.[dataKey] ?? {}) as Record<string, any>;

  if (dataKey === "s5_echo") {
    const hasPasp = values.pasp !== null && values.pasp !== undefined;
    const hasTrv = values.trv !== null && values.trv !== undefined;
    if (!hasPasp && !hasTrv) {
      issues._section = "Section 5 needs PASP or TRV to be completed.";
    }
  }
  if (dataKey === "s6_intraop") {
    const { cpbMinutes, crossClampMinutes } = values;
    if (
      cpbMinutes !== null &&
      cpbMinutes !== undefined &&
      crossClampMinutes !== null &&
      crossClampMinutes !== undefined &&
      crossClampMinutes > cpbMinutes
    ) {
      issues.crossClampMinutes = "Aortic cross-clamp time cannot exceed CPB time.";
    }
  }
  if (section.id === "s8" || section.id === "s7" || section.id === "s6" || section.id === "s9") {
    for (const message of dateIntegrityErrors(data)) {
      if (!issues._section) issues._section = message;
    }
  }
  return issues;
}

export interface ValidationResult {
  success: boolean;
  /** Field-level messages keyed by field key (or _section for cross-field). */
  issues: Record<string, string>;
}

export function validateSectionData(
  sectionId: SectionId,
  data: Record<string, any>,
): ValidationResult {
  const section = getSection(sectionId);
  if (!section) return { success: false, issues: { _section: "Unknown section" } };
  const schema = sectionSchemas[section.dataKey];
  const parsed = schema.safeParse(data?.[section.dataKey] ?? {});
  const issues: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join(".");
      if (path.startsWith("daily.")) {
        if (!issues._section) {
          issues._section =
            "A saved daily follow-up entry has invalid data. Open that day and correct it.";
        }
        continue;
      }
      if (!issues[path]) issues[path] = issue.message;
    }
  }
  Object.assign(issues, sectionRefinement(section.dataKey, data));
  return { success: Object.keys(issues).length === 0, issues };
}

export const patientSchema = z
  .object(
    Object.fromEntries(
      SECTIONS.map((section) => {
        const shape: Record<string, z.ZodTypeAny> = {};
        for (const field of section.fields) {
          Object.assign(shape, buildFieldEntry(field));
        }
        return [section.dataKey, z.object(shape).partial()];
      }),
    ),
  )
  .partial()
  .superRefine((data, ctx) => {
    for (const message of dateIntegrityErrors(data as Record<string, any>)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [] });
    }
  });

export type PatientData = z.infer<typeof patientSchema>;

/** Removes hidden conditional fields and unknown keys before storage. */
export function sanitizeSectionData(
  sectionId: SectionId,
  sectionData: Record<string, any>,
  rootData: Record<string, any>,
): Record<string, any> {
  if (sectionId === "custom") {
    // Dynamic question ids: keep every valid answer (including <id>__other keys).
    return sanitizeCustomAnswers(sectionData);
  }
  const section = getSection(sectionId)!;
  const cleaned: Record<string, any> = {};
  const source = sectionData ?? {};
  for (const field of section.fields) {
    const value = source[field.key];
    cleaned[field.key] = value === undefined ? null : value;
    if (field.other) {
      const otherValue = source[`${field.key}Other`];
      cleaned[`${field.key}Other`] = otherValue === undefined ? null : otherValue;
    }
  }
  // Per-day s9 snapshots live beside the flat fields and survive sanitizing.
  if (sectionId === "s9" && source.daily !== undefined) {
    cleaned.daily = sanitizeFollowupDaily(source.daily);
  }
  // Hidden conditional fields are stored as null.
  Object.assign(cleaned, hiddenFieldValues(sectionId, rootData));
  return cleaned;
}