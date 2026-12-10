// Append-only audit log. Code only ever inserts; updates and deletes are
// intentionally not exposed.

import { model, models, Schema } from "mongoose";

export const AUDIT_ACTIONS = [
  "login",
  "logout",
  "create",
  "update",
  "delete",
  "restore",
  "archive",
  "unarchive",
  "purge",
  "export",
  "sync",
  "user_change",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

const AuditLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    username: { type: String },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient" },
    mrn: { type: String },
    changes: [
      {
        _id: false,
        path: { type: String, required: true },
        from: { type: Schema.Types.Mixed },
        to: { type: Schema.Types.Mixed },
      },
    ],
    ip: { type: String },
    userAgent: { type: String },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ patientId: 1, createdAt: -1 });
AuditLogSchema.index({ userId: 1, createdAt: -1 });

const AuditLog = models.AuditLog ?? model("AuditLog", AuditLogSchema);

export default AuditLog;