// Server-side patient operations. All section writes are field-level $set
// updates guarded by the version the client last saw (optimistic concurrency);
// derived values are recomputed here so an out-of-date client cannot persist
// inconsistent data.

import mongoose, { Types } from "mongoose";
import Patient from "@/models/Patient";
import type { SectionId } from "@/config/types";
import { sectionDataKey, SECTIONS } from "@/config/fields";
import { applyDerived } from "@/lib/derived";
import { computeSectionStatuses, dateIntegrityErrors, isRecordComplete } from "@/lib/sections";
import { sanitizeSectionData, validateSectionData } from "@/schemas";
import { writeAudit, diffFields } from "@/lib/audit";
import { isValidMrn, normalizeMrn } from "@/lib/mrn";
import { decryptField, isEncrypted } from "@/lib/crypto";
import { loadFormQuestions } from "@/lib/server/form-settings";
import {
  customOtherKey,
  questionsForSection,
  validateCustomAnswers,
} from "@/lib/custom-questions";

/** Finds the highest RHDxxx MRN and returns the next one (RHD001, RHD002, ...). */
export async function getNextMrn(): Promise<string> {
  const doc = await Patient.findOne({
    mrn: { $regex: "^RHD\\d{3}$" },
    deletedAt: null,
  })
    .sort({ mrn: -1 })
    .select("mrn")
    .lean<{ mrn: string }>();

  if (!doc) return "RHD001";

  const match = doc.mrn.match(/^RHD(\d{3})$/);
  if (!match) return "RHD001";

  const next = parseInt(match[1], 10) + 1;
  return `RHD${String(next).padStart(3, "0")}`;
}

export type ServiceResult<T> =
  | ({ ok: true } & T)
  | {
      ok: false;
      error: string;
      code?: string;
      serverVersion?: number;
      serverSection?: any;
      serverUpdatedAt?: Date | null;
      issues?: Record<string, string>;
    };

export interface Actor {
  userId: string;
  username: string;
  role: "admin" | "clerk" | "viewer";
}

export interface PatientView {
  _id: string;
  clientId: string;
  studyId: string | null;
  /** null in the de-identified view. */
  mrn: string | null;
  names: string | null;
  phone: string | null;
  status: string;
  sectionStatus: Record<string, string>;
  sectionUpdatedAt: Record<string, string | null>;
  version: number;
  schemaVersion: number;
  deletedAt: string | null;
  archivedAt: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  data: Record<string, any>;
}

/** Lifecycle scopes. Re-exported so callers keep importing from here. */
export type { PatientScope } from "@/lib/patient-scope";
export { scopeFilter } from "@/lib/patient-scope";

import { scopeFilter } from "@/lib/patient-scope";
import type { PatientScope } from "@/lib/patient-scope";

/** Decrypts an encrypted identification value (names/phone) for the API
 *  surface, so consumers get plaintext names instead of ciphertext or null. */
function decryptIdentificationValue(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  if (isEncrypted(value)) {
    try {
      const decrypted = decryptField(value);
      return decrypted ? decrypted : null;
    } catch {
      return value;
    }
  }
  return value;
}

export function toPatientView(doc: any): PatientView {
  // toObject() converts the whole document to plain objects and applies the
  // schema getters (decrypting names/phone). JSON.stringify alone would keep
  // the ciphertext and leak mongoose internals into the browser payload.
  const plain =
    typeof doc?.toObject === "function"
      ? doc.toObject({ getters: true, flattenMaps: true, virtuals: false })
      : { ...doc };
  const data = plain.data ?? {};
  const sectionStatus: Record<string, string> = { ...(plain.sectionStatus ?? {}) };
  const sectionUpdatedAt: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(plain.sectionUpdatedAt ?? {})) {
    if (!value) {
      sectionUpdatedAt[key] = null;
      continue;
    }
    const parsed = new Date(value as Date | string);
    sectionUpdatedAt[key] = Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return {
    _id: String(plain._id),
    clientId: plain.clientId,
    studyId: plain.studyId ?? null,
    mrn: plain.mrn,
    names: decryptIdentificationValue(data?.identification?.names),
    phone: decryptIdentificationValue(data?.identification?.phone),
    status: plain.status,
    sectionStatus,
    sectionUpdatedAt,
    version: plain.version,
    schemaVersion: plain.schemaVersion,
    deletedAt: plain.deletedAt ? new Date(plain.deletedAt).toISOString() : null,
    archivedAt: plain.archivedAt ? new Date(plain.archivedAt).toISOString() : null,
    isDemo: Boolean(plain.isDemo),
    createdAt: plain.createdAt ? new Date(plain.createdAt).toISOString() : "",
    updatedAt: plain.updatedAt ? new Date(plain.updatedAt).toISOString() : "",
    data,
  };
}

/** Drops names, phone and MRN; replaces them with the study ID. */
export function toDeidentified(view: PatientView): Record<string, any> {
  const { mrn, names, phone, ...rest } = view;
  return { ...rest, studyId: view.studyId, mrn: null, names: null, phone: null };
}

function flattenSection(
  sectionId: SectionId,
  incoming: Record<string, any>,
): Record<string, any> {
  const flat: Record<string, any> = {};
  for (const [key, value] of Object.entries(incoming ?? {})) {
    flat[`data.${sectionDataKey(sectionId)}.${key}`] = value;
  }
  return flat;
}

function conflictResult(doc: any, sectionId: SectionId) {
  const dataKey = sectionDataKey(sectionId);
  return {
    ok: false as const,
    error:
      "This section was changed by someone else after you loaded it. Reload the section to merge the changes.",
    code: "version_conflict",
    serverVersion: doc.version,
    serverSection: doc.data?.[dataKey] ?? {},
    serverUpdatedAt: doc.sectionUpdatedAt?.[sectionId] ?? null,
  };
}

export async function createPatient(
  input: { clientId: string; mrn: string; data?: Record<string, any>; isDemo?: boolean },
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{ patient: PatientView }>> {
  const mrn = normalizeMrn(input.mrn);
  if (!isValidMrn(mrn)) {
    return { ok: false, error: "Hospital ID (MRN) is not in the expected format (4-12 characters, letters/digits/hyphen)" };
  }
  const duplicate = await Patient.findOne({ mrn, deletedAt: null }).select("_id mrn");
  if (duplicate) {
    return {
      ok: false,
      error: `A record with MRN ${mrn} already exists. Use a different MRN or open the existing record.`,
      code: "duplicate_mrn",
    };
  }

  const data: Record<string, any> = {};
  for (const section of SECTIONS) {
    const cleaned = sanitizeSectionData(section.id, input.data?.[section.dataKey] ?? {}, input.data ?? {});
    const derived = applyDerived(section.id, cleaned, input.data ?? {});
    data[section.dataKey] = derived.data;
  }
  const dateErrors = dateIntegrityErrors(data);
  if (dateErrors.length > 0) return { ok: false, error: dateErrors[0] };

  const customQuestions = await loadFormQuestions();
  const sectionStatuses = computeSectionStatuses(data, customQuestions);
  const complete = isRecordComplete(data, customQuestions);

  try {
    const doc = await Patient.create({
      clientId: input.clientId,
      mrn,
      createdBy: actor.userId,
      updatedBy: actor.userId,
      isDemo: Boolean(input.isDemo),
      data,
      sectionStatus: sectionStatuses,
      sectionUpdatedAt: Object.fromEntries(SECTIONS.map((s) => [s.id, new Date()])),
      status: complete ? "complete" : "draft",
    });
    await writeAudit({
      userId: actor.userId,
      username: actor.username,
      action: "create",
      patientId: String(doc._id),
      mrn,
      changes: [{ path: "record", from: null, to: "created" }],
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { ok: true, patient: toPatientView(doc) };
  } catch (error: any) {
    if (error?.code === 11000) {
      return { ok: false, error: `A record with MRN ${mrn} already exists.`, code: "duplicate_mrn" };
    }
    throw error;
  }
}

export interface UpdateSectionInput {
  patientId?: string;
  clientId?: string;
  sectionId: SectionId;
  fields: Record<string, any>;
  /** Document version the client last saw (fallback guard). */
  version?: number;
  /**
   * Section-level timestamp the client last saw. When present, concurrency is
   * checked per section: two clerks editing different sections at the same
   * time both succeed, while a stale write to the same section is rejected.
   */
  sectionUpdatedAt?: string | Date | null;
  /** True when the clerk pressed "Save and Next": run format/date validation. */
  markComplete?: boolean;
}

export async function updateSection(
  input: UpdateSectionInput,
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{ patient: PatientView; changes: { path: string; from: unknown; to: unknown }[] }>> {
  const query: any = input.patientId
    ? { _id: new Types.ObjectId(input.patientId) }
    : { clientId: input.clientId };
  const doc = await Patient.findOne(query);
  if (!doc || doc.deletedAt) {
    return { ok: false, error: "Record not found", code: "not_found" };
  }
  const sectionId = input.sectionId;
  const syncedAt = input.sectionUpdatedAt ? new Date(input.sectionUpdatedAt) : null;
  const serverSectionTs = doc.sectionUpdatedAt?.[sectionId]
    ? new Date(doc.sectionUpdatedAt[sectionId])
    : null;
  const sectionMovedBySomeoneElse = Boolean(
    syncedAt && serverSectionTs && serverSectionTs.getTime() > syncedAt.getTime(),
  );
  if (sectionMovedBySomeoneElse) {
    return conflictResult(doc, sectionId);
  }
  if (!syncedAt && input.version !== undefined && doc.version !== input.version) {
    return conflictResult(doc, sectionId);
  }

  const dataKey = sectionDataKey(input.sectionId);
  const isCustom = input.sectionId === "custom";
  const customQuestions = await loadFormQuestions();
  const before = { ...(doc.data?.[dataKey] ?? {}) };
  const cleaned = sanitizeSectionData(input.sectionId, input.fields, doc.data ?? {});
  const derived = applyDerived(input.sectionId, { ...before, ...cleaned }, doc.data ?? {});
  let after = derived.data;
  if (isCustom) {
    // Only accept answers for questions that still exist. This prevents stale
    // clients (or hand-crafted requests) from writing arbitrary dynamic keys.
    const allowedKeys = new Set<string>();
    for (const question of customQuestions) {
      allowedKeys.add(question.id);
      if (question.allowOther) allowedKeys.add(customOtherKey(question.id));
    }
    const current = Object.fromEntries(
      Object.entries(cleaned).filter(([key]) => allowedKeys.has(key)),
    );
    after = { ...before, ...current };
  }
  const mergedData = { ...(doc.data ?? {}), [dataKey]: after };
  const dateErrors = dateIntegrityErrors(mergedData);
  if (dateErrors.length > 0) return { ok: false, error: dateErrors[0] };
  if (input.markComplete) {
    // Same validation layer the client used; the server never trusts the client.
    // Empty answers are accepted; only format/date rules can stop a save.
    const validation = isCustom
      ? validateCustomAnswers(customQuestions, after)
      : validateSectionData(sectionId, mergedData);
    if (!validation.success) {
      return {
        ok: false,
        error:
          validation.issues._section ??
          Object.values(validation.issues)[0] ??
          "Section has invalid answers",
        code: "incomplete_section",
        issues: validation.issues,
      };
    }
    // Questions added to this section are validated together with the section.
    if (!isCustom) {
      const sectionQuestions = questionsForSection(customQuestions, input.sectionId);
      const customValidation = validateCustomAnswers(sectionQuestions, mergedData.custom ?? {});
      if (!customValidation.success) {
        return {
          ok: false,
          error: Object.values(customValidation.issues)[0] ?? "Added questions are not complete",
          code: "incomplete_section",
          issues: customValidation.issues,
        };
      }
    }
  }

  const sectionStatuses = computeSectionStatuses(mergedData, customQuestions);
  const filter: any = syncedAt
    ? { ...query, [`sectionUpdatedAt.${sectionId}`]: { $lte: syncedAt } }
    : { ...query, version: input.version ?? doc.version };

  const $set: Record<string, any> = {
    ...flattenSection(input.sectionId, after),
    [`sectionStatus.${input.sectionId}`]: sectionStatuses[input.sectionId],
    [`sectionUpdatedAt.${input.sectionId}`]: new Date(),
    updatedBy: actor.userId,
    // A finished record stays finished while missing fields are filled later.
    status:
      doc.status === "complete" || isRecordComplete(mergedData, customQuestions)
        ? "complete"
        : "draft",
  };
  const result = await Patient.updateOne(filter, { $set, $inc: { version: 1 } });
  if (result.matchedCount === 0) {
    return conflictResult(doc, sectionId);
  }

  const changes = diffFields(before, after);
  if (changes.length > 0) {
    await writeAudit({
      userId: actor.userId,
      username: actor.username,
      action: "update",
      patientId: String(doc._id),
      mrn: doc.mrn,
      changes,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }
  const updated = await Patient.findOne(query);
  return { ok: true, patient: toPatientView(updated), changes };
}

export async function softDeletePatient(
  input: { patientId: string },
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{}>> {
  const doc = await Patient.findById(input.patientId);
  if (!doc || doc.deletedAt) return { ok: false, error: "Record not found", code: "not_found" };
  await Patient.updateOne(
    { _id: doc._id, version: doc.version },
    { $set: { deletedAt: new Date(), deletedBy: actor.userId }, $inc: { version: 1 } },
  );
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "delete",
    patientId: String(doc._id),
    mrn: doc.mrn,
    changes: [{ path: "deletedAt", from: null, to: "now" }],
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ok: true };
}

/**
 * Hides a record from the working queue without removing it from reports or
 * exports. Distinct from delete: archived records are still part of the study
 * dataset and are still editable.
 */
export async function archivePatient(
  input: { patientId: string },
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{}>> {
  const doc = await Patient.findById(input.patientId);
  if (!doc) return { ok: false, error: "Record not found", code: "not_found" };
  if (doc.deletedAt) {
    return { ok: false, error: "Deleted records cannot be archived. Restore it first.", code: "deleted" };
  }
  if (doc.archivedAt) {
    return { ok: false, error: "Record is already archived", code: "already_archived" };
  }
  await Patient.updateOne(
    { _id: doc._id, version: doc.version },
    { $set: { archivedAt: new Date(), archivedBy: actor.userId }, $inc: { version: 1 } },
  );
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "archive",
    patientId: String(doc._id),
    mrn: doc.mrn,
    changes: [{ path: "archivedAt", from: null, to: "now" }],
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ok: true };
}

/** Returns an archived record to the working queue. Exports never change. */
export async function unarchivePatient(
  input: { patientId: string },
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{}>> {
  const doc = await Patient.findById(input.patientId);
  if (!doc) return { ok: false, error: "Record not found", code: "not_found" };
  if (!doc.archivedAt) {
    return { ok: false, error: "Record is not archived", code: "not_archived" };
  }
  await Patient.updateOne(
    { _id: doc._id, version: doc.version },
    { $set: { archivedAt: null, archivedBy: null } as any, $inc: { version: 1 } },
  );
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "unarchive",
    patientId: String(doc._id),
    mrn: doc.mrn,
    changes: [{ path: "archivedAt", from: "now", to: null }],
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ok: true };
}

/** Permanent removal of a single soft-deleted record. Irreversible. */
export async function purgePatient(
  input: { patientId: string },
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{}>> {
  const doc = await Patient.findById(input.patientId);
  // Only deleted records may be purged; active and archived ones are protected.
  if (!doc || !doc.deletedAt) {
    return { ok: false, error: "Record not found in deleted records", code: "not_found" };
  }
  await Patient.deleteOne({ _id: doc._id });
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "purge",
    patientId: String(doc._id),
    mrn: doc.mrn,
    changes: [{ path: "record", from: "deleted", to: "purged" }],
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ok: true };
}

/** "Empty deleted" - permanently removes every soft-deleted record. */
export async function purgeDeletedPatients(
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{ purged: number }>> {
  const docs = await Patient.find({ deletedAt: { $ne: null } }).select("_id mrn").lean();
  if (docs.length === 0) return { ok: true, purged: 0 };
  const result = await Patient.deleteMany({ deletedAt: { $ne: null } });
  const purged = result.deletedCount ?? docs.length;
  // One audit entry per record: the audit log is append-only and is the only
  // remaining trace once the records themselves are gone.
  for (const doc of docs) {
    await writeAudit({
      userId: actor.userId,
      username: actor.username,
      action: "purge",
      patientId: String(doc._id),
      mrn: doc.mrn,
      changes: [{ path: "record", from: "deleted", to: "purged (bulk)" }],
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }
  return { ok: true, purged };
}

export async function restorePatient(
  input: { patientId: string },
  actor: Actor,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<ServiceResult<{}>> {
  const doc = await Patient.findById(input.patientId);
  if (!doc || !doc.deletedAt) return { ok: false, error: "Record not found or not deleted", code: "not_found" };
  const clash = await Patient.findOne({ mrn: doc.mrn, deletedAt: null, _id: { $ne: doc._id } });
  if (clash) {
    return { ok: false, error: `MRN ${doc.mrn} is used by another active record.`, code: "duplicate_mrn" };
  }
  await Patient.updateOne(
    { _id: doc._id, version: doc.version },
    { $set: { deletedAt: null, deletedBy: null }, $inc: { version: 1 } },
  );
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "restore",
    patientId: String(doc._id),
    mrn: doc.mrn,
    changes: [{ path: "deletedAt", from: "now", to: null }],
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ok: true };
}

export async function findDuplicateMrn(mrn: string): Promise<PatientView | null> {
  const doc = await Patient.findOne({ mrn: normalizeMrn(mrn), deletedAt: null });
  return doc ? toPatientView(doc) : null;
}

export async function listRecentPatients(
  limit = 20,
  scope: PatientScope = "active",
): Promise<PatientView[]> {
  const docs = await Patient.find(scopeFilter(scope))
    .sort({ updatedAt: -1 })
    .limit(limit);
  return docs.map(toPatientView);
}

/**
 * Every record in a scope, including soft-deleted ones - used by the home
 * table's Archive and Deleted tabs. Archived records are the same rows as the
 * active list plus `archivedAt`, so no separate query shape is needed.
 */
export async function listPatientsByScope(
  scope: PatientScope,
  limit = 1000,
): Promise<PatientView[]> {
  const docs = await Patient.find(scopeFilter(scope))
    .sort({ updatedAt: -1 })
    .limit(limit);
  return docs.map(toPatientView);
}

export { mongoose };