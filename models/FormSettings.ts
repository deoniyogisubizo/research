// Global form configuration: the custom questions added from Settings. A
// single document (key "default") holds the ordered question list; the
// patient "Additional questions" section reads the same list.

import { model, models, Schema } from "mongoose";
import { CUSTOM_QUESTION_TYPES } from "@/lib/custom-questions";
import { SECTION_IDS } from "@/config/types";

const QuestionSchema = new Schema(
  {
    id: { type: String, required: true },
    label: { type: String, required: true, trim: true, maxlength: 500 },
    helpText: { type: String, default: "", trim: true, maxlength: 500 },
    type: { type: String, enum: CUSTOM_QUESTION_TYPES, required: true },
    required: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    options: { type: [String], default: [] },
    allowOther: { type: Boolean, default: false },
    // Section the question is rendered in ("custom" = Additional questions).
    section: { type: String, enum: SECTION_IDS, default: "custom" },
  },
  { _id: false },
);

const FormSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    questions: { type: [QuestionSchema], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false },
);

const FormSettings = models.FormSettings ?? model("FormSettings", FormSettingsSchema, "formsettings");

export default FormSettings;
