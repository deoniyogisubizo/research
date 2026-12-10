// IndexedDB (Dexie) database `rhd-entry`. Tables:
//   patients   full local copy of a record, keyed by clientId
//   drafts     per-field unsaved changes
//   syncQueue  pending operations with retry state
//   meta       last sync time, cached user profile, pending conflicts

import Dexie from "dexie";
import type { SectionId } from "@/config/types";

export interface PatientLocal {
  clientId: string;
  /** Server _id once the record has been synced (needed for delete/restore). */
  serverId?: string;
  /** Set once the record leaves the working queue; still part of the dataset. */
  archivedAt?: string | null;
  /** Set once the record is soft-deleted, so a cached copy is not mistaken for
   *  an active record. Local records never had this, which is why deleted
   *  records kept reappearing under the Active filter. */
  deletedAt?: string | null;
  mrn: string;
  studyId: string | null;
  names: string | null;
  phone: string | null;
  status: string;
  sectionStatus: Record<string, string>;
  sectionUpdatedAt: Record<string, string | null>;
  data: Record<string, any>;
  /** Last synced snapshot per section (3-way merge baseline). */
  base: Record<string, Record<string, any>>;
  version: number;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  /** Sections with queued changes. */
  dirtySections: string[];
}

export interface DraftRow {
  id?: number;
  clientId: string;
  sectionId: SectionId;
  fieldKey: string;
  value: unknown;
  updatedAt: number;
}

export interface SyncOp {
  id?: number;
  operationId: string;
  type: "create" | "section-update" | "delete" | "restore";
  clientId: string;
  sectionId?: SectionId;
  fields?: Record<string, any>;
  base?: Record<string, any> | null;
  sectionUpdatedAt?: string | null;
  version?: number;
  markComplete?: boolean;
  mrn?: string;
  data?: Record<string, any>;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: number;
  state: "queued" | "conflict";
  createdAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export interface ConflictInfo {
  operationId: string;
  clientId: string;
  sectionId: SectionId;
  conflicts: { key: string; localValue: unknown; serverValue: unknown }[];
  serverUpdatedAt: string | null;
  createdAt: number;
}

class RhdDatabase extends Dexie {
  patients!: Dexie.Table<PatientLocal, string>;
  drafts!: Dexie.Table<DraftRow, number>;
  syncQueue!: Dexie.Table<SyncOp, number>;
  meta!: Dexie.Table<MetaRow, string>;

  constructor() {
    super("rhd-entry");
    this.version(1).stores({
      patients: "clientId, mrn, status, updatedAt",
      drafts: "++id, clientId, sectionId, fieldKey",
      syncQueue: "++id, operationId, type, state, createdAt",
      meta: "key",
    });
    // Older installs were missing keys used by the save path, so every draft
    // lookup threw. These versions add them and keep existing local data.
    this.version(2).stores({
      patients: "clientId, mrn, status, updatedAt",
      drafts: "++id, clientId, sectionId, fieldKey, [clientId+sectionId+fieldKey]",
      syncQueue: "++id, operationId, type, state, createdAt",
      meta: "key",
    });
    this.version(3).stores({
      patients: "clientId, mrn, status, updatedAt",
      drafts: "++id, clientId, sectionId, fieldKey, [clientId+sectionId+fieldKey]",
      syncQueue: "++id, operationId, type, state, createdAt, clientId",
      meta: "key",
    });
  }
}

export const db = new RhdDatabase();