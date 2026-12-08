// Shared types for the field registry. The registry in config/fields.ts is the
// single source of truth: form UI, Zod validation, Mongoose schemas, Excel
// export and the codebook are all generated from these definitions.

export type FieldKind =
  | "text"
  | "longtext"
  | "number"
  | "date"
  | "boolean"
  | "radio"
  | "checkbox"
  | "select"
  | "group";

export interface FieldOption {
  value: string;
  label: string;
}

export type Condition =
  | { field: string; equals?: string | number | boolean; in?: string[]; truthy?: boolean }
  | { allOf: Condition[] }
  | { anyOf: Condition[] };

export interface GroupField extends FieldDef {
  subFields: FieldDef[];
  array?: boolean;
  maxItems?: number;
}

export interface FieldDef {
  /** camelCase key inside the section data object (e.g. hbValue). */
  key: string;
  /** Question number from the questionnaire (1-156). */
  q: number;
  label: string;
  kind: FieldKind;
  options?: FieldOption[];
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  /**
   * Legacy completion hint. No field blocks a save, and a section is marked
   * complete only when every field has an answer, so this flag is not enforced.
   */
  required?: boolean;
  /** Checkbox groups with an "Other" text field: sibling <key>Other string. */
  other?: boolean;
  /** Option value that clears all others when selected (None). */
  exclusiveOption?: string;
  conditional?: Condition;
  /** Name of a derived function in lib/calc.ts that suggests this value. */
  derived?: string;
  /** Derived radio fields stay editable unless autoEditable is false. */
  autoEditable?: boolean;
  /** Encrypted at rest (names, phone). */
  encrypted?: boolean;
  /** Override the default storage type implied by kind. */
  mongoType?: "Number" | "String" | "Boolean" | "Date";
  /** Render as a searchable select instead of segmented buttons. */
  searchable?: boolean;
  /** Stack options vertically instead of in a grid. */
  stacked?: boolean;
  helpText?: string;
  /** Render the control across the full form width. */
  wide?: boolean;
  /** Marks the primary exposure variable for display emphasis. */
  exposure?: boolean;
  /** Child fields for kind === "group". */
  subFields?: FieldDef[];
  /** kind === "group" stored as an array (mechanical valves, up to 3). */
  array?: boolean;
  maxItems?: number;
}

export type SectionId =
  | "identification"
  | "s1"
  | "s2"
  | "s3"
  | "s4"
  | "s5"
  | "s6"
  | "s7"
  | "s8"
  | "s9"
  | "custom";

export interface SectionDef {
  id: SectionId;
  /** Section number shown in the UI (identification has none). */
  num?: number;
  title: string;
  /** Key inside patient.data. */
  dataKey: string;
  fields: FieldDef[];
}

export const SECTION_IDS: SectionId[] = [
  "identification",
  "s1",
  "s2",
  "s3",
  "s4",
  "s5",
  "s6",
  "s7",
  "s8",
  "s9",
  "custom",
];

/** Sections counted towards record completion (identification is the header). */
export const COMPLETION_SECTIONS: SectionId[] = [
  "s1",
  "s2",
  "s3",
  "s4",
  "s5",
  "s6",
  "s7",
  "s8",
  "s9",
];