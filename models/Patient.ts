// Patient record: one document per patient. Section-level writes always use
// $set on data.<section>.<field> paths (never a whole-object replace) so two
// clerks editing different sections never overwrite each other.

import { model, models, Schema, type Document } from "mongoose";
import { sectionSchemas } from "./sections";
import { encryptedStringPlugin } from "@/lib/crypto";
import { nextSequence, formatStudyId } from "./Counter";
import { sectionDataKey } from "@/config/fields";
import { SECTION_IDS, COMPLETION_SECTIONS } from "@/config/types";
import type { SectionId } from "@/config/types";

export const SECTION_STATUSES = ["not_started", "in_progress", "complete"] as const;
export type SectionStatusValue = (typeof SECTION_STATUSES)[number];

export const RECORD_STATUSES = ["draft", "complete"] as const;

const baseSectionStatus: Record<string, string> = {};
const sectionStatusShape: Record<string, any> = {};
for (const id of SECTION_IDS) {
  baseSectionStatus[id] = "not_started";
  sectionStatusShape[id] = { type: String, enum: SECTION_STATUSES, default: "not_started" };
}

const PatientSchema = new Schema(
  {
    clientId: { type: String, required: true, unique: true },
    studyId: { type: String, unique: true, sparse: true },
    mrn: { type: String, required: true, uppercase: true, trim: true },
    mrnSearch: { type: String, lowercase: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
    version: { type: Number, default: 1 },
    schemaVersion: { type: Number, default: 1 },
    status: { type: String, enum: RECORD_STATUSES, default: "draft" },
    sectionStatus: {
      type: new Schema(sectionStatusShape, { _id: false, minimize: false }),
      default: () => ({ ...baseSectionStatus }),
    },
    sectionUpdatedAt: {
      type: new Schema(
        Object.fromEntries(SECTION_IDS.map((id) => [id, { type: Date, default: Date.now }])),
        { _id: false, minimize: false },
      ),
      default: () => ({}),
    },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: Schema.Types.ObjectId, ref: "User" },
    isDemo: { type: Boolean, default: false },
    data: {
      identification: sectionSchemas.identification,
      s1_sociodemographic: sectionSchemas.s1,
      s2_rhdHistory: sectionSchemas.s2,
      s3_comorbidities: sectionSchemas.s3,
      s4_preop: sectionSchemas.s4,
      s5_echo: sectionSchemas.s5,
      s6_intraop: sectionSchemas.s6,
      s7_postop: sectionSchemas.s7,
      s8_discharge: sectionSchemas.s8,
      s9_followup: sectionSchemas.s9,
      custom: { type: Schema.Types.Mixed, default: {} },
    },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

// names and phone are encrypted at rest; they cannot be searched, so lookup is
// by MRN only (mrnSearch is the lowercase collation-friendly key).
encryptedStringPlugin(PatientSchema, ["data.identification.names", "data.identification.phone"]);

// Unique MRN among non-deleted records (a soft-deleted MRN may be reused),
// case-insensitive through a strength:2 collation.
PatientSchema.index(
  { mrn: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null }, collation: { locale: "en", strength: 2 } },
);
PatientSchema.index({ mrnSearch: 1 });
PatientSchema.index({ status: 1, updatedAt: -1 });
PatientSchema.index({ deletedAt: 1 });
PatientSchema.index({ archivedAt: 1 });
PatientSchema.index({ archivedAt: 1, updatedAt: -1 });
PatientSchema.index({ "data.s6_intraop.surgeryDate": -1 });
PatientSchema.index({ "data.s5_echo.phSeverity": 1 });
PatientSchema.index({ "data.identification.sex": 1 });
PatientSchema.index({ "data.s8_discharge.dischargeStatus": 1 });
PatientSchema.index({ "data.s1_sociodemographic.residence": 1 });

PatientSchema.pre("validate", function (next) {
  this.mrnSearch = (this.mrn ?? "").toLowerCase();
  next();
});

PatientSchema.pre("save", async function (next) {
  this.mrnSearch = (this.mrn ?? "").toLowerCase();
  if (this.isNew && !this.studyId) {
    const seq = await nextSequence("studyId");
    this.studyId = await formatStudyId(seq);
  }
  next();
});

PatientSchema.statics.assignStudyId = async function (): Promise<string> {
  const seq = await nextSequence("studyId");
  return formatStudyId(seq);
};

export interface PatientDocument extends Document {
  clientId: string;
  studyId?: string;
  mrn: string;
  mrnSearch: string;
  createdBy?: any;
  updatedBy?: any;
  version: number;
  schemaVersion: number;
  status: string;
  sectionStatus: Record<string, string>;
  sectionUpdatedAt: Record<string, Date>;
  deletedAt: Date | null;
  deletedBy?: any;
  archivedAt: Date | null;
  archivedBy?: any;
  isDemo: boolean;
  data: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const Patient = models.Patient ?? model<PatientDocument>("Patient", PatientSchema, "patients");

export function sectionStatusFor(statusMap: Record<string, string> | undefined, id: SectionId): string {
  return statusMap?.[id] ?? "not_started";
}

export { COMPLETION_SECTIONS, sectionDataKey };

export default Patient;