// POST /api/sync - accepts a batch of queued operations from the device and
// returns per-item results. Idempotent: a repeated operationId returns the
// stored result instead of applying twice.

import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB, warmDB } from "@/lib/db";
import Patient from "@/models/Patient";
import SyncLog from "@/models/SyncLog";
import { getActor, requestMeta } from "@/lib/server/session";
import { createPatient, softDeletePatient, restorePatient, updateSection } from "@/lib/server/patients";
import { mergeSection, applyConflictChoices, type FieldConflict } from "@/lib/sync";
import { sectionDataKey } from "@/config/fields";
import type { SectionId } from "@/config/types";

warmDB();

export const dynamic = "force-dynamic";

const operationSchema = z.object({
  operationId: z.string().min(8),
  type: z.enum(["create", "section-update", "delete", "restore"]),
  clientId: z.string().min(4).max(64),
  patientId: z.string().optional(),
  mrn: z.string().optional(),
  data: z.record(z.any()).optional(),
  sectionId: z.string().optional(),
  fields: z.record(z.any()).optional(),
  /** Last synced snapshot of this section (3-way merge baseline). */
  base: z.record(z.any()).optional(),
  sectionUpdatedAt: z.string().optional(),
  version: z.number().int().optional(),
  markComplete: z.boolean().optional(),
});

type Operation = z.infer<typeof operationSchema>;

interface OperationResult {
  operationId: string;
  ok: boolean;
  code?: string;
  error?: string;
  patient?: any;
  conflicts?: FieldConflict[];
  serverVersion?: number;
  serverSection?: Record<string, any>;
  serverUpdatedAt?: string | null;
}

export async function POST(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  await connectDB();
  const body = await request.json().catch(() => null);
  const parsed = z.object({ operations: z.array(operationSchema) }).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid sync payload" }, { status: 400 });
  }
  const meta = requestMeta(request);
  const results: OperationResult[] = [];

  for (const op of parsed.data.operations) {
    const stored = (await SyncLog.findOne({ operationId: op.operationId }).lean()) as
      | { result?: OperationResult }
      | null;
    if (stored) {
      results.push(stored.result as OperationResult);
      continue;
    }
    const result = await applyOperation(op, actor, meta);
    try {
      await SyncLog.create({
        operationId: op.operationId,
        clientId: op.clientId,
        type: op.type,
        result,
      });
    } catch (error: any) {
      if (error?.code === 11000) {
        const existing = (await SyncLog.findOne({ operationId: op.operationId }).lean()) as
          | { result?: OperationResult }
          | null;
        if (existing) {
          results.push(existing.result as OperationResult);
          continue;
        }
      }
      throw error;
    }
    results.push(result);
  }

  return NextResponse.json({ results });
}

async function applyOperation(op: Operation, actor: any, meta: { ip: string | null; userAgent: string | null }): Promise<OperationResult> {
  const base: OperationResult = { operationId: op.operationId, ok: true };
  try {
    switch (op.type) {
      case "create": {
        if (!op.mrn) return { ...base, ok: false, code: "invalid", error: "MRN is required" };
        const result = await createPatient({ clientId: op.clientId, mrn: op.mrn, data: op.data }, actor, meta);
        if (!result.ok) {
          return { ...base, ok: false, code: result.code ?? "error", error: result.error };
        }
        return { ...base, patient: result.patient };
      }
      case "section-update": {
        if (!op.sectionId || !op.fields) {
          return { ...base, ok: false, code: "invalid", error: "sectionId and fields are required" };
        }
        const doc = await Patient.findOne({ clientId: op.clientId, deletedAt: null });
        if (!doc) {
          return { ...base, ok: false, code: "not_found", error: "Record not found on the server" };
        }
        const sectionId = op.sectionId as SectionId;
        const dataKey = sectionDataKey(sectionId);
        const serverTs = doc.sectionUpdatedAt?.[sectionId]
          ? new Date(doc.sectionUpdatedAt[sectionId]).getTime()
          : 0;
        const localTs = op.sectionUpdatedAt ? Date.parse(op.sectionUpdatedAt) : 0;

        let fields = op.fields;
        let version = op.version;
        if (op.base && serverTs > localTs) {
          const merge = mergeSection(
            { data: op.fields, updatedAt: localTs, base: op.base },
            { data: doc.data?.[dataKey] ?? {}, updatedAt: serverTs, base: op.base },
          );
          if (merge.conflicts.length > 0) {
            return {
              ...base,
              ok: false,
              code: "conflict",
              conflicts: merge.conflicts,
              serverVersion: doc.version,
              serverSection: doc.data?.[dataKey] ?? {},
              serverUpdatedAt: doc.sectionUpdatedAt?.[sectionId]?.toISOString?.() ?? null,
            };
          }
          fields = applyConflictChoices(merge, {});
          version = doc.version;
        }
        const result = await updateSection(
          {
            clientId: op.clientId,
            sectionId,
            fields,
            version,
            sectionUpdatedAt: op.sectionUpdatedAt ?? null,
            markComplete: Boolean(op.markComplete),
          },
          actor,
          meta,
        );
        if (!result.ok) {
          return {
            ...base,
            ok: false,
            code: result.code ?? "error",
            error: result.error,
            serverVersion: result.serverVersion,
            serverSection: result.serverSection,
            serverUpdatedAt: (result.serverUpdatedAt as Date | undefined | null)?.toISOString?.() ?? null,
          };
        }
        return { ...base, patient: result.patient };
      }
      case "delete": {
        if (!op.patientId) return { ...base, ok: false, code: "invalid", error: "patientId is required" };
        const result = await softDeletePatient({ patientId: op.patientId }, actor, meta);
        return result.ok ? base : { ...base, ok: false, code: result.code ?? "error", error: result.error };
      }
      case "restore": {
        if (!op.patientId) return { ...base, ok: false, code: "invalid", error: "patientId is required" };
        const result = await restorePatient({ patientId: op.patientId }, actor, meta);
        return result.ok ? base : { ...base, ok: false, code: result.code ?? "error", error: result.error };
      }
      default:
        return { ...base, ok: false, code: "invalid", error: "Unknown operation type" };
    }
  } catch (error: any) {
    return { ...base, ok: false, code: "error", error: error?.message ?? "Sync failed" };
  }
}