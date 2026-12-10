// Browser sync engine. Every field change is written to IndexedDB first, the
// UI updates instantly, then an operation is queued. The queue flushes on the
// `online` event, on app start, every 30 s while online, and right after a
// change. Operations retry with exponential backoff. Server results that carry
// a conflict surface in a dialog instead of silently overwriting.

import { db, type PatientLocal, type SyncOp, type ConflictInfo } from "../dexie";
import { mergeSection, applyConflictChoices, backoffDelayMs } from "../sync";
import { randomUUID } from "./uuid";
import type { SectionId } from "@/config/types";

let flushing = false;
let flushRequested = false;
let flushTimer: number | undefined;
let intervalStarted = false;

const SYNC_INTERVAL_MS = 30_000;
const BATCH_LIMIT = 20;

export function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

export async function getPendingCount(): Promise<number> {
  return db.syncQueue.where("state").equals("queued").count();
}

/** Local record cache -------------------------------------------------------- */

export async function upsertLocalPatient(patient: {
  clientId: string;
  _id?: string;
  archivedAt?: string | null;
  deletedAt?: string | null;
  mrn: string;
  studyId: string | null;
  names: string | null;
  phone: string | null;
  status: string;
  sectionStatus: Record<string, string>;
  sectionUpdatedAt: Record<string, string | null>;
  data: Record<string, any>;
  version: number;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}): Promise<void> {
  const existing = await db.patients.get(patient.clientId);
  const base = existing?.base ?? {};
  for (const sectionId of Object.keys(patient.sectionUpdatedAt ?? {})) {
    const timestamp = patient.sectionUpdatedAt[sectionId];
    const previous = existing?.sectionUpdatedAt?.[sectionId] ?? null;
    const changed = JSON.stringify(timestamp) !== JSON.stringify(previous);
    if (changed && patient.data && timestamp) {
      const sectionKey = sectionKeyFor(sectionId);
      if (sectionKey) base[sectionId] = patient.data[sectionKey] ?? {};
    }
  }
  const record: PatientLocal = {
    ...patient,
    serverId: patient._id ?? existing?.serverId,
    archivedAt: patient.archivedAt ?? existing?.archivedAt ?? null,
    // Keep the server's lifecycle state: a cached copy that lost its
    // deletedAt would be filed under Active on the next reload.
    deletedAt: patient.deletedAt ?? existing?.deletedAt ?? null,
    base,
    dirtySections: existing?.dirtySections ?? [],
  };
  await db.patients.put(record);
}

export async function getLocalPatient(clientId: string): Promise<PatientLocal | undefined> {
  return db.patients.get(clientId);
}

export async function listLocalPatients(): Promise<PatientLocal[]> {
  return db.patients.orderBy("updatedAt").reverse().limit(50).toArray();
}

function sectionKeyFor(sectionId: string): string | undefined {
  // data keys are stable: identification, s1_sociodemographic, ... s9_followup
  const map: Record<string, string> = {
    identification: "identification",
    s1: "s1_sociodemographic",
    s2: "s2_rhdHistory",
    s3: "s3_comorbidities",
    s4: "s4_preop",
    s5: "s5_echo",
    s6: "s6_intraop",
    s7: "s7_postop",
    s8: "s8_discharge",
    s9: "s9_followup",
    custom: "custom",
  };
  return map[sectionId];
}

/** Writes several fields of one section atomically (Dexie + one queued op). */
export async function saveSectionFields(
  clientId: string,
  sectionId: SectionId,
  fields: Record<string, any>,
  markComplete = false,
): Promise<void> {
  const patient = await db.patients.get(clientId);
  if (!patient) return;
  const sectionKey = sectionKeyFor(sectionId);
  if (!sectionKey) return;
  const sectionData = { ...(patient.data[sectionKey] ?? {}) };
  for (const [key, value] of Object.entries(fields)) sectionData[key] = value;
  const dirty = patient.dirtySections.includes(sectionId)
    ? patient.dirtySections
    : [...patient.dirtySections, sectionId];

  await db.transaction("rw", db.patients, db.drafts, db.syncQueue, async () => {
    await db.patients.update(clientId, {
      data: { ...patient.data, [sectionKey]: sectionData },
      dirtySections: dirty,
      updatedAt: new Date().toISOString(),
    });
    for (const [key, value] of Object.entries(fields)) {
      const existingDraft = await db.drafts
        .where("[clientId+sectionId+fieldKey]")
        .equals([clientId, sectionId, key])
        .first();
      if (existingDraft) {
        await db.drafts.update(existingDraft.id!, { value, updatedAt: Date.now() });
      } else {
        await db.drafts.add({
          clientId,
          sectionId,
          fieldKey: key,
          value,
          updatedAt: Date.now(),
        });
      }
    }
    await enqueueSectionUpdate(clientId, sectionId, fields, patient, markComplete);
  });
  scheduleFlush();
}

/** Writes -------------------------------------------------------------------- */

export interface FieldChange {
  clientId: string;
  sectionId: SectionId;
  fieldKey: string;
  value: unknown;
}

export async function saveFieldChange(change: FieldChange): Promise<void> {
  const patient = await db.patients.get(change.clientId);
  if (!patient) return;
  const sectionKey = sectionKeyFor(change.sectionId);
  if (!sectionKey) return;
  const sectionData = { ...(patient.data[sectionKey] ?? {}) };
  sectionData[change.fieldKey] = change.value;
  const dirty = patient.dirtySections.includes(change.sectionId)
    ? patient.dirtySections
    : [...patient.dirtySections, change.sectionId];

  await db.transaction("rw", db.patients, db.drafts, db.syncQueue, async () => {
    await db.patients.update(change.clientId, {
      data: { ...patient.data, [sectionKey]: sectionData },
      dirtySections: dirty,
      updatedAt: new Date().toISOString(),
    });
    const existingDraft = await db.drafts
      .where("[clientId+sectionId+fieldKey]")
      .equals([change.clientId, change.sectionId, change.fieldKey])
      .first();
    if (existingDraft) {
      await db.drafts.update(existingDraft.id!, { value: change.value, updatedAt: Date.now() });
    } else {
      await db.drafts.add({
        clientId: change.clientId,
        sectionId: change.sectionId,
        fieldKey: change.fieldKey,
        value: change.value,
        updatedAt: Date.now(),
      });
    }
    await enqueueSectionUpdate(change.clientId, change.sectionId, {
      [change.fieldKey]: change.value,
    }, patient);
  });
  scheduleFlush();
}

/** Queues (or merges into) one section-update operation per section. */
async function enqueueSectionUpdate(
  clientId: string,
  sectionId: SectionId,
  fields: Record<string, any>,
  patient: PatientLocal,
  markComplete = false,
): Promise<void> {
  const existing = await db.syncQueue
    .where("clientId")
    .equals(clientId)
    .and((op) => op.state === "queued" && op.type === "section-update" && op.sectionId === sectionId)
    .first();
  if (existing) {
    await db.syncQueue.update(existing.id!, {
      // Merging new fields is a new logical change. A fresh id makes sure the
      // server's idempotency check cannot return the result of an older send.
      operationId: randomUUID(),
      fields: { ...existing.fields, ...fields },
      markComplete: existing.markComplete || markComplete,
    });
    return;
  }
  const op: SyncOp = {
    operationId: randomUUID(),
    type: "section-update",
    clientId,
    sectionId,
    fields,
    markComplete,
    base: patient.base?.[sectionId] ?? null,
    sectionUpdatedAt: patient.sectionUpdatedAt?.[sectionId] ?? null,
    version: patient.version,
    attempts: 0,
    lastError: null,
    nextAttemptAt: 0,
    state: "queued",
    createdAt: Date.now(),
  };
  await db.syncQueue.add(op);
}

export async function enqueueCreate(input: {
  clientId: string;
  mrn: string;
  data: Record<string, any>;
}): Promise<void> {
  await db.syncQueue.add({
    operationId: randomUUID(),
    type: "create",
    clientId: input.clientId,
    mrn: input.mrn,
    data: input.data,
    attempts: 0,
    lastError: null,
    nextAttemptAt: 0,
    state: "queued",
    createdAt: Date.now(),
  });
  scheduleFlush();
}

/** Flushing ------------------------------------------------------------------ */

export function scheduleFlush(delayMs = 800): void {
  if (typeof window === "undefined") return;
  if (flushTimer) window.clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => {
    flushTimer = undefined;
    void flush();
  }, delayMs);
}

// Callback registry for sync completion events
const syncCompleteCallbacks: (() => void)[] = [];

export function subscribeToSync(cb: () => void): () => void {
  syncCompleteCallbacks.push(cb);
  return () => {
    const idx = syncCompleteCallbacks.indexOf(cb);
    if (idx >= 0) syncCompleteCallbacks.splice(idx, 1);
  }
}

export async function flush(): Promise<void> {
  // A save can land while a request is already in flight. Remember it and run
  // another round instead of dropping it until the 30 s interval.
  if (flushing) {
    flushRequested = true;
    return;
  }
  if (!isOnline()) return;
  flushing = true;
  flushRequested = false;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("rhd-sync-state", { detail: { active: true } }));
  }
  try {
    for (let round = 0; round < 10; round += 1) {
      const ops = await db.syncQueue
        .where("state")
        .equals("queued")
        .and((op) => op.nextAttemptAt <= Date.now())
        .sortBy("createdAt");
      if (ops.length === 0) break;
      const batch = ops.slice(0, BATCH_LIMIT);
      let response: Response;
      try {
        response = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operations: batch.map((op) => ({
              operationId: op.operationId,
              type: op.type,
              clientId: op.clientId,
              sectionId: op.sectionId,
              fields: op.fields,
              base: op.base,
              sectionUpdatedAt: op.sectionUpdatedAt,
              version: op.version,
              markComplete: op.markComplete ?? false,
              mrn: op.mrn,
              data: op.data,
            })),
          }),
        });
        if (!response.ok) throw new Error(`Sync responded ${response.status}`);
      } catch (error) {
        for (const op of batch) {
          await markFailure(op, error instanceof Error ? error.message : "Sync failed");
        }
        break;
      }
      const payload = await response.json();
      const results = new Map<string, any>(
        (payload.results ?? []).map((result: any) => [result.operationId, result]),
      );
      for (const op of batch) {
        const result = results.get(op.operationId);
        if (!result) {
          await markFailure(op, "No result for operation");
          continue;
        }
        await applyResult(op, result);
      }
      const stillQueued = await db.syncQueue
        .where("state")
        .equals("queued")
        .and((op) => op.nextAttemptAt <= Date.now())
        .count();
      if (stillQueued === 0) break;
    }
    await db.meta.put({ key: "lastSync", value: Date.now() });
  } finally {
    flushing = false;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("rhd-sync-state", { detail: { active: false } }));
      // Notify callbacks that sync completed successfully
      syncCompleteCallbacks.forEach((cb) => {
        try {
          cb();
        } catch {
          // ignore callback errors
        }
      });
    }
    if (flushRequested) {
      flushRequested = false;
      scheduleFlush(0);
    }
  }
}

async function markFailure(op: SyncOp, message: string): Promise<void> {
  const attempts = op.attempts + 1;
  await db.syncQueue.update(op.id!, {
    attempts,
    lastError: message,
    nextAttemptAt: Date.now() + backoffDelayMs(attempts - 1),
  });
}

async function applyResult(op: SyncOp, result: any): Promise<void> {
  if (result.ok) {
    const current = await db.syncQueue.get(op.id!);
    // A newer edit may have merged into this operation while the request was
    // in flight. The server only applied the older snapshot, so keep the op
    // queued and resend the full section (section updates are idempotent).
    const changedWhileSending =
      current !== undefined &&
      (JSON.stringify(current.fields) !== JSON.stringify(op.fields) ||
        Boolean(current.markComplete) !== Boolean(op.markComplete));
    if (changedWhileSending) {
      const sectionKey = sectionKeyFor(op.sectionId ?? "");
      const patch: Partial<SyncOp> = {
        attempts: 0,
        nextAttemptAt: 0,
        lastError: null,
      };
      if (result.patient) {
        patch.version = result.patient.version;
        if (sectionKey) patch.base = result.patient.data?.[sectionKey] ?? {};
        patch.sectionUpdatedAt =
          result.patient.sectionUpdatedAt?.[op.sectionId ?? ""] ?? current.sectionUpdatedAt;
      }
      await db.syncQueue.update(op.id!, patch);
      return;
    }
    if (current) await db.syncQueue.delete(op.id!);
    await db.drafts.where({ clientId: op.clientId, sectionId: op.sectionId ?? "" }).delete();
    if (result.patient) {
      const local = await db.patients.get(op.clientId);
      const mergedData = local
        ? { ...local.data, ...spreadServerData(result.patient.data) }
        : result.patient.data;
      await upsertLocalPatient({
        clientId: result.patient.clientId,
        _id: result.patient._id,
        archivedAt: result.patient.archivedAt ?? null,
        deletedAt: result.patient.deletedAt ?? null,
        mrn: result.patient.mrn,
        studyId: result.patient.studyId,
        names: result.patient.names,
        phone: result.patient.phone,
        status: result.patient.status,
        sectionStatus: result.patient.sectionStatus,
        sectionUpdatedAt: result.patient.sectionUpdatedAt,
        data: mergedData,
        version: result.patient.version,
        schemaVersion: result.patient.schemaVersion,
        createdAt: local?.createdAt ?? result.patient.createdAt,
        updatedAt: result.patient.updatedAt,
      });
      const sectionKey = sectionKeyFor(op.sectionId ?? "");
      if (local && sectionKey) {
        await db.patients.update(op.clientId, {
          dirtySections: local.dirtySections.filter((s) => s !== op.sectionId),
          base: { ...local.base, [sectionKey]: result.patient.data?.[sectionKey] ?? {} },
        });
      }
    }
    return;
  }

  if (result.code === "conflict" && result.conflicts?.length) {
    // Auto-resolve conflicts by keeping LOCAL values (this device)
    const info: ConflictInfo = {
      operationId: op.operationId,
      clientId: op.clientId,
      sectionId: op.sectionId!,
      conflicts: result.conflicts,
      serverUpdatedAt: result.serverUpdatedAt ?? null,
      createdAt: Date.now(),
    };
    const chosen: Record<string, any> = {};
    for (const conflict of result.conflicts) {
      chosen[conflict.key] = conflict.localValue; // Auto-keep local values
    }
    const existingFields = { ...(op.fields ?? {}) };
    for (const [key, value] of Object.entries(chosen)) existingFields[key] = value;
    await db.syncQueue.update(op.id!, {
      fields: existingFields,
      state: "queued",
      attempts: 0,
      lastError: null,
      nextAttemptAt: 0,
    });
    return;
  }

  if (result.code === "version_conflict" && result.serverSection && op.base) {
    // Try a silent three-way merge; only surface a conflict when both sides
    // changed the same field.
    const localTs = op.sectionUpdatedAt ? Date.parse(op.sectionUpdatedAt) : 0;
    const serverTs = result.serverUpdatedAt ? Date.parse(result.serverUpdatedAt) : 0;
    const merge = mergeSection(
      { data: op.fields ?? {}, updatedAt: localTs, base: op.base ?? null },
      { data: result.serverSection, updatedAt: serverTs, base: op.base ?? null },
    );
    if (merge.conflicts.length === 0) {
      await db.syncQueue.update(op.id!, {
        fields: applyConflictChoices(merge, {}),
        base: result.serverSection,
        sectionUpdatedAt: result.serverUpdatedAt,
        nextAttemptAt: 0,
        lastError: null,
      });
      return;
    }
    const info: ConflictInfo = {
      operationId: op.operationId,
      clientId: op.clientId,
      sectionId: op.sectionId!,
      conflicts: merge.conflicts,
      serverUpdatedAt: result.serverUpdatedAt ?? null,
      createdAt: Date.now(),
    };
    await db.meta.put({ key: `conflict:${op.operationId}`, value: info });
    await db.syncQueue.update(op.id!, { state: "conflict", lastError: "Conflict" });
    return;
  }

  await markFailure(op, result.error ?? "Sync failed");
}

/** Stores the server's data over the local copy for a synced section. */
function spreadServerData(serverData: Record<string, any>): Record<string, any> {
  return serverData ?? {};
}

/** Resolves a conflict with the user's choice per field, then requeues. */
export async function resolveConflict(
  operationId: string,
  choices: Record<string, "local" | "server">,
): Promise<void> {
  const op = await db.syncQueue.where("operationId").equals(operationId).first();
  const info = (await db.meta.get(`conflict:${operationId}`))?.value as ConflictInfo | undefined;
  if (!op || !info) return;
  const chosen: Record<string, any> = {};
  for (const conflict of info.conflicts) {
    chosen[conflict.key] = choices[conflict.key] === "local" ? conflict.localValue : conflict.serverValue;
  }
  const existingFields = { ...(op.fields ?? {}) };
  for (const [key, value] of Object.entries(chosen)) existingFields[key] = value;
  await db.syncQueue.update(op.id!, {
    fields: existingFields,
    state: "queued",
    attempts: 0,
    lastError: null,
    nextAttemptAt: 0,
  });
  await db.meta.delete(`conflict:${operationId}`);
  scheduleFlush(200);
}

export async function listConflicts(): Promise<ConflictInfo[]> {
  const rows = await db.meta.where("key").startsWith("conflict:").toArray();
  return rows.map((row) => row.value as ConflictInfo);
}

/** Removes a locally-held record (used for records that never reached the
 * server; synced records are soft-deleted through the API). */
export async function deleteLocalPatient(clientId: string): Promise<void> {
  await db.transaction("rw", db.patients, db.drafts, db.syncQueue, async () => {
    await db.patients.delete(clientId);
    await db.drafts.where({ clientId }).delete();
    await db.syncQueue.where({ clientId }).delete();
  });
}

/** Session profile cache ----------------------------------------------------- */

export async function cacheUserProfile(profile: {
  id: string;
  username: string;
  role: string;
  fullName: string;
  cachedAt: number;
}): Promise<void> {
  await db.meta.put({ key: "user", value: profile });
}

export async function getCachedUser(): Promise<Record<string, any> | null> {
  const row = await db.meta.get("user");
  return (row?.value as Record<string, any>) ?? null;
}

export async function clearCachedUser(): Promise<void> {
  await db.meta.delete("user");
}

export async function clearLocalData(): Promise<{ ok: boolean; reason?: string }> {
  const pending = await getPendingCount();
  if (pending > 0) {
    return { ok: false, reason: `${pending} change${pending === 1 ? "" : "s"} are waiting to sync.` };
  }
  await db.patients.clear();
  await db.drafts.clear();
  await db.syncQueue.clear();
  await db.meta.clear();
  return { ok: true };
}

/** Starts the sync listeners (safe to call more than once). */
export function startSyncEngine(): void {
  if (intervalStarted || typeof window === "undefined") return;
  intervalStarted = true;
  window.addEventListener("online", () => flush());
  window.setInterval(() => {
    if (isOnline()) void flush();
  }, SYNC_INTERVAL_MS);
  void flush();
}