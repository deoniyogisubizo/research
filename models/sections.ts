// Mongoose sub-schemas generated from the field registry. Every field is
// optional (clients save partial records); required rules are enforced by the
// Zod layer at section completion, not by Mongoose.

import { Schema, type SchemaDefinition, type SchemaOptions } from "mongoose";
import type { FieldDef, SectionId } from "@/config/types";
import { fieldsOf } from "@/config/fields";

const options: SchemaOptions = { _id: false, minimize: false, versionKey: false };

function baseType(field: FieldDef): SchemaDefinition[string] {
  if (field.mongoType === "Number") {
    if (field.options && field.options.length > 0) {
      return { type: Number, enum: field.options.map((o) => Number(o.value)) };
    }
    return { type: Number, min: field.min, max: field.max };
  }
  switch (field.kind) {
    case "number":
      return { type: Number, min: field.min, max: field.max };
    case "date":
      return Date;
    case "boolean":
      return Boolean;
    case "radio":
    case "select":
      return { type: String, enum: (field.options ?? []).map((o) => o.value) };
    case "checkbox":
      return [{ type: String, enum: (field.options ?? []).map((o) => o.value) }];
    case "longtext":
      return { type: String, maxlength: 2000 };
    case "group": {
      const shape: SchemaDefinition = {};
      for (const sub of field.subFields ?? []) {
        shape[sub.key] = baseType(sub);
      }
      return field.array ? [new Schema(shape, options)] : new Schema(shape, options);
    }
    case "text":
    default:
      return field.key === "mrn" ? { type: String, uppercase: true, trim: true } : String;
  }
}

export function buildSectionSchema(sectionId: SectionId): Schema {
  const shape: SchemaDefinition = {};
  for (const field of fieldsOf(sectionId)) {
    shape[field.key] = baseType(field);
    if (field.other) shape[`${field.key}Other`] = String;
  }
  // One saved snapshot per follow-up day: { "YYYY-MM-DD": { ...s9 fields } }.
  if (sectionId === "s9") {
    shape.daily = { type: Schema.Types.Mixed };
  }
  return new Schema(shape, options);
}

export const sectionSchemas: Record<SectionId, Schema> = {
  identification: buildSectionSchema("identification"),
  s1: buildSectionSchema("s1"),
  s2: buildSectionSchema("s2"),
  s3: buildSectionSchema("s3"),
  s4: buildSectionSchema("s4"),
  s5: buildSectionSchema("s5"),
  s6: buildSectionSchema("s6"),
  s7: buildSectionSchema("s7"),
  s8: buildSectionSchema("s8"),
  s9: buildSectionSchema("s9"),
  custom: new Schema({}, { ...options, strict: false }),
};