// Append-only audit trail. Every create, update, delete, restore, export and
// login is written through writeAudit(). Names and phone are masked in the
// changes array because the values themselves are encrypted at rest.

import mongoose, { type AnyKeys, type UpdateQuery } from "mongoose";
import AuditLog, { type AuditAction } from "@/models/AuditLog";
import { connectDB } from "./db";

const MASK = "***masked***";

function maskValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length <= 2 ? MASK : MASK;
  return MASK;
}

export function maskSensitivePath(path: string, value: unknown): unknown {
  if (
    path.endsWith("identification.names") ||
    path.endsWith("identification.phone") ||
    path === "names" ||
    path === "phone"
  ) {
    return maskValue(value);
  }
  return value;
}

export interface AuditInput {
  userId?: string | null;
  username?: string;
  action: AuditAction;
  patientId?: string | null;
  mrn?: string | null;
  changes?: { path: string; from: unknown; to: unknown }[];
  ip?: string | null;
  userAgent?: string | null;
}

export async function writeAudit(input: AuditInput): Promise<void> {
  await connectDB();
  const changes = (input.changes ?? []).map((change) => ({
    path: change.path,
    from: maskSensitivePath(change.path, change.from),
    to: maskSensitivePath(change.path, change.to),
  }));
  const entry: AnyKeys<InstanceType<typeof AuditLog>> = {
    userId: input.userId ? new mongoose.Types.ObjectId(input.userId) : undefined,
    username: input.username,
    action: input.action,
    patientId: input.patientId ? new mongoose.Types.ObjectId(input.patientId) : undefined,
    mrn: input.mrn ?? undefined,
    changes,
    ip: input.ip ?? undefined,
    userAgent: input.userAgent ?? undefined,
  };
  await AuditLog.create(entry);
}

/** Diff two flat objects into before/after change entries. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  prefix = "",
): { path: string; from: unknown; to: unknown }[] {
  const changes: { path: string; from: unknown; to: unknown }[] = [];
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const key of keys) {
    const path = prefix ? `${prefix}.${key}` : key;
    const from = before?.[key];
    const to = after?.[key];
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) {
      changes.push({ path, from: from ?? null, to: to ?? null });
    }
  }
  return changes;
}

export type { UpdateQuery };