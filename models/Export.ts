// Record of every generated export (audit trail for data leaving the system).

import { model, models, Schema } from "mongoose";

const ExportSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    username: { type: String },
    filters: { type: Schema.Types.Mixed },
    deidentified: { type: Boolean, default: false },
    recordCount: { type: Number, default: 0 },
    format: { type: String, enum: ["xlsx", "csv"], required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

const Export = models.Export ?? model("Export", ExportSchema);

export default Export;