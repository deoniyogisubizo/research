// Conditional visibility rules, evaluated against the whole record data object.
// Hidden fields are not validated and are stored as null.

import type { Condition, FieldDef } from "@/config/types";
import { getSection } from "@/config/fields";
import type { SectionId } from "@/config/types";

export type DataObject = Record<string, any>;

export function matchesCondition(condition: Condition, data: DataObject): boolean {
  if ("allOf" in condition) return condition.allOf.every((c) => matchesCondition(c, data));
  if ("anyOf" in condition) return condition.anyOf.some((c) => matchesCondition(c, data));
  const value = data[condition.field];
  if (condition.truthy !== undefined) {
    return condition.truthy ? Boolean(value) : !value;
  }
  if (condition.equals !== undefined) {
    return String(value ?? "") === String(condition.equals);
  }
  if (condition.in !== undefined) {
    if (Array.isArray(value)) {
      return condition.in.some((option) => value.includes(option));
    }
    return condition.in.includes(String(value ?? ""));
  }
  return true;
}

export function isFieldVisible(field: FieldDef, data: DataObject): boolean {
  if (!field.conditional) return true;
  return matchesCondition(field.conditional, data);
}

/** Visibility evaluated within one section, with access to the other sections. */
export function visibleFields(sectionId: SectionId, data: DataObject): FieldDef[] {
  const section = getSection(sectionId);
  if (!section) return [];
  const sectionData = (data?.[section.dataKey] ?? {}) as DataObject;
  const other: DataObject = { ...data };
  // Conditions reference sibling fields in the same section most of the time;
  // also expose root-level keys so cross-section conditions can work.
  const merged: DataObject = { ...sectionData, ...other };
  return section.fields.filter((field) => isFieldVisible(field, merged));
}

export function isVisibleInSection(sectionId: SectionId, key: string, data: DataObject): boolean {
  const field = getSection(sectionId)?.fields.find((f) => f.key === key);
  if (!field) return false;
  const sectionData = (data?.[getSection(sectionId)!.dataKey] ?? {}) as DataObject;
  return isFieldVisible(field, { ...sectionData, ...data });
}

/** Returns true if the field has a conditional rule and is currently visible. */
export function isConditionalAndVisible(sectionId: SectionId, key: string, data: DataObject): boolean {
  const field = getSection(sectionId)?.fields.find((f) => f.key === key);
  if (!field?.conditional) return false;
  const sectionData = (data?.[getSection(sectionId)!.dataKey] ?? {}) as DataObject;
  return isFieldVisible(field, { ...sectionData, ...data });
}

/** Values of fields that are currently hidden; they must be stripped to null. */
export function hiddenFieldValues(sectionId: SectionId, data: DataObject): Record<string, unknown> {
  const section = getSection(sectionId);
  if (!section) return {};
  const sectionData = (data?.[section.dataKey] ?? {}) as DataObject;
  const result: Record<string, unknown> = {};
  for (const field of section.fields) {
    if (!isFieldVisible(field, { ...sectionData, ...data })) {
      result[field.key] = null;
      if (field.other) result[`${field.key}Other`] = null;
    }
  }
  return result;
}