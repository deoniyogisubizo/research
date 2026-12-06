// Sync operation log: makes POST /api/sync idempotent. If the same
// operationId arrives twice (retry after a network drop) the earlier result
// is returned instead of applying the operation twice.

import { model, models, Schema } from "mongoose";

const SyncLogSchema = new Schema(
  {
    operationId: { type: String, required: true },
    clientId: { type: String },
    type: { type: String },
    result: { type: Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

SyncLogSchema.index({ operationId: 1 }, { unique: true });
SyncLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const SyncLog = models.SyncLog ?? model("SyncLog", SyncLogSchema);

export default SyncLog;