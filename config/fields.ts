// Single source of truth for every questionnaire field.
//
// The form renderer, Zod schemas, Mongoose models, Excel export and the
// codebook are all generated from this registry. To add or change a question,
// edit the matching file in config/sections/ and everything else follows.

import type { FieldDef, SectionDef, SectionId } from "./types";
import { identification } from "./sections/identification";
import { s1 } from "./sections/s1";
import { s2 } from "./sections/s2";
import { s3 } from "./sections/s3";
import { s4 } from "./sections/s4";
import { s5 } from "./sections/s5";
import { s6 } from "./sections/s6";
import { s7 } from "./sections/s7";
import { s8 } from "./sections/s8";
import { s9 } from "./sections/s9";
import { custom } from "./sections/custom";

export const SECTIONS: SectionDef[] = [
  identification,
  s1,
  s2,
  s3,
  s4,
  s5,
  s6,
  s7,
  s8,
  s9,
  custom,
];

export const SECTION_MAP: Record<SectionId, SectionDef> = SECTIONS.reduce(
  (acc, section) => {
    acc[section.id] = section;
    return acc;
  },
  {} as Record<SectionId, SectionDef>,
);

export function getSection(id: string): SectionDef | undefined {
  return SECTION_MAP[id as SectionId];
}

export function sectionDataKey(id: string): string {
  return SECTION_MAP[id as SectionId]?.dataKey ?? id;
}

export const ALL_FIELDS: FieldDef[] = SECTIONS.flatMap((s) => s.fields);

export function fieldsOf(sectionId: SectionId): FieldDef[] {
  return SECTION_MAP[sectionId]?.fields ?? [];
}

export function getField(sectionId: SectionId, key: string): FieldDef | undefined {
  return fieldsOf(sectionId).find((f) => key === f.key || key === `${f.key}Other`);
}

/** Every data key of a section, including the sibling <field>Other keys. */
export function sectionDataKeys(sectionId: SectionId): string[] {
  const keys: string[] = [];
  for (const field of fieldsOf(sectionId)) {
    keys.push(field.key);
    if (field.other) keys.push(`${field.key}Other`);
  }
  return keys;
}

export function totalQuestions(): number {
  return 156;
}

/** All distinct question numbers, used by the codebook. */
export function allQuestionNumbers(): number[] {
  return Array.from(new Set(ALL_FIELDS.map((f) => f.q))).sort((a, b) => a - b);
}