// Per-field Zod builders generated from the field registry. One shared schema
// is used on the client (react-hook-form resolver) and on the server
// (API route validation).

import { z } from "zod";
import type { FieldDef, FieldOption } from "@/config/types";
import { isValidMrn, isValidRwandanPhone } from "@/lib/mrn";

function optionsMessage(field: FieldDef): string {
  return `${field.label}: choose one of ${(field.options ?? [])
    .map((o: FieldOption) => o.label)
    .join(", ")}`;
}

function enumSchema(field: FieldDef): z.ZodTypeAny {
  const values = (field.options ?? []).map((o) => o.value) as [string, ...string[]];
  if (values.length === 0) return z.string().nullable().optional();
  const base = z
    .enum(values, { message: optionsMessage(field) })
    .nullable()
    .optional();
  if (!field.required) return base;
  return base.superRefine((value, ctx) => {
    if (value === null || value === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${field.label} is required.` });
    }
  });
}

function numberSchema(field: FieldDef): z.ZodTypeAny {
  const unit = field.unit ? ` ${field.unit}` : "";
  const range =
    field.min !== undefined && field.max !== undefined
      ? ` between ${field.min} and ${field.max}${unit}`
      : "";
  return z
    .preprocess((value) => {
      if (value === null || value === undefined || value === "") return null;
      const parsed = typeof value === "number" ? value : Number(value);
      return parsed;
    }, z.number({ invalid_type_error: `${field.label} must be a number` }))
    .nullable()
    .optional()
    .superRefine((value, ctx) => {
      if (value === null || value === undefined) {
        if (field.required) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${field.label} is required.` });
        }
        return;
      }
      if (field.min !== undefined && value < field.min) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field.label} must be${range || ` at least ${field.min}${unit}`}`,
        });
      }
      if (field.max !== undefined && value > field.max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field.label} must be${range || ` at most ${field.max}${unit}`}`,
        });
      }
    });
}

function dateSchema(field: FieldDef): z.ZodTypeAny {
  return z
    .preprocess((value) => {
      if (value === null || value === undefined || value === "") return null;
      const parsed = value instanceof Date ? value : new Date(value as string);
      if (Number.isNaN(parsed.getTime())) return undefined;
      return parsed;
    }, z.date({ invalid_type_error: `${field.label} must be a valid date` }))
    .nullable()
    .optional();
}

function textSchema(field: FieldDef): z.ZodTypeAny {
  let schema: z.ZodTypeAny = z.string({ invalid_type_error: `${field.label} must be text` }).trim();
  if (field.key === "mrn") {
    schema = schema.refine((value) => value === "" || isValidMrn(value), {
      message: "Hospital ID (MRN) is not in the expected format (4-12 characters, letters/digits/hyphen)",
    });
  }
  if (field.key === "phone") {
    schema = schema.refine((value) => value === "" || isValidRwandanPhone(value), {
      message: "Telephone number must be a Rwandan format, e.g. 07XXXXXXXX",
    });
  }
  const answer = schema.nullable().optional().transform((v) => (v === undefined ? null : v));
  if (!field.required) return answer;
  return answer.superRefine((value, ctx) => {
    const empty = value === null || value === undefined || (typeof value === "string" && value.trim() === "");
    if (empty) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${field.label} is required.` });
  });
}

function longTextSchema(field: FieldDef): z.ZodTypeAny {
  const answer = z
    .string({ invalid_type_error: `${field.label} must be text` })
    .trim()
    .max(2000, `${field.label} must be 2000 characters or fewer`)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? null : v));
  if (!field.required) return answer;
  return answer.superRefine((value, ctx) => {
    const empty = value === null || value === undefined || (typeof value === "string" && value.trim() === "");
    if (empty) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${field.label} is required.` });
  });
}

function checkboxSchema(field: FieldDef): z.ZodTypeAny {
  const values = (field.options ?? []).map((o) => o.value) as [string, ...string[]];
  const inner =
    values.length > 0 ? z.enum(values, { message: optionsMessage(field) }) : z.string();
  const schema = z.array(inner).nullable().optional();
  if (!field.required) return schema;
  return schema.superRefine((value, ctx) => {
    const arr = Array.isArray(value) ? value : [];
    if (arr.length === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${field.label} is required.` });
  });
}

function booleanSchema(field: FieldDef): z.ZodTypeAny {
  const schema = z.boolean().nullable().optional();
  if (!field.required) return schema;
  return schema.superRefine((value, ctx) => {
    if (value === null || value === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${field.label} is required.` });
    }
  });
}

function numericEnumSchema(field: FieldDef, allowed: number[]): z.ZodTypeAny {
  const literals = allowed.map((n) => z.literal(n));
  const inner: z.ZodTypeAny =
    literals.length === 1
      ? literals[0]
      : z.union(literals as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]], {
          message: optionsMessage(field),
        });
  return z
    .preprocess((value) => {
      if (value === null || value === undefined || value === "") return null;
      const parsed = typeof value === "number" ? value : Number(value);
      return Number.isNaN(parsed) ? undefined : parsed;
    }, inner)
    .nullable()
    .optional();
}

function groupSchema(field: FieldDef): z.ZodTypeAny {
  const subSchema = z.object(
    Object.fromEntries(
      (field.subFields ?? []).map((sub) => [sub.key, buildFieldSchema(sub)]),
    ),
  );
  if (field.array) {
    return z.array(subSchema).max(field.maxItems ?? 3).nullable().optional();
  }
  return subSchema.nullable().optional();
}

export function buildFieldSchema(field: FieldDef): z.ZodTypeAny {
  if (field.kind === "group") return groupSchema(field);
  if (field.mongoType === "Number") {
    if (field.options && field.options.length > 0) {
      return numericEnumSchema(
        field,
        field.options.map((o) => Number(o.value)),
      );
    }
    return numberSchema(field);
  }
  switch (field.kind) {
    case "number":
      return numberSchema(field);
    case "date":
      return dateSchema(field);
    case "radio":
    case "select":
      return enumSchema(field);
    case "checkbox":
      return checkboxSchema(field);
    case "boolean":
      return booleanSchema(field);
    case "longtext":
      return longTextSchema(field);
    case "text":
    default:
      return textSchema(field);
  }
}

/** Zod schema for one field plus its optional <key>Other sibling. */
export function buildFieldEntry(field: FieldDef): Record<string, z.ZodTypeAny> {
  const entry: Record<string, z.ZodTypeAny> = { [field.key]: buildFieldSchema(field) };
  if (field.other) {
    entry[`${field.key}Other`] = z
      .string()
      .trim()
      .max(300, "Other text must be 300 characters or fewer")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v));
  }
  return entry;
}