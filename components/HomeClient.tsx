"use client";

// Home client: record search (MRN or name) with live duplicate awareness, new
// patient, continue last record, and the recent-records table (server rows
// merged with local IndexedDB copies so it also works with no network). Every
// row carries a checkbox for bulk selection, plus Edit and Delete actions.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Trash2, RefreshCw } from "lucide-react";
import { db, type PatientLocal } from "@/lib/dexie";
import {
  listLocalPatients,
  startSyncEngine,
  enqueueCreate,
  deleteLocalPatient,
  subscribeToSync,
} from "@/lib/offline/sync-engine";
import { randomUUID } from "@/lib/offline/uuid";
import { countCompleteSections } from "@/lib/sections";
import { CheckboxIcon } from "./CheckboxIcon";
import { mrnFormatHint, isValidMrn } from "@/lib/mrn";
import type { PatientView } from "@/lib/server/patients";
import { DeleteConfirmationModal } from "@/components/DeleteConfirmationModal";

interface HomeClientProps {
  role: "admin" | "clerk" | "viewer";
  initialPatients: PatientView[];
}

type Row = { patient: PatientView | PatientLocal; serverId: string | null };

function mergePatients(
  initial: PatientView[],
  local: PatientLocal[],
  server: PatientView[],
): Row[] {
  const merged = new Map<string, Row>();
  // 1. Start with initial (SSR) patients - they have correct serverId from _id
  for (const patient of initial) {
    merged.set(patient.clientId, { patient, serverId: patient._id });
  }
  // 2. Add local patients ONLY if not already present, or if they have a valid serverId
  // Local patients without serverId are unsynced drafts - keep them but don't overwrite synced records
  for (const localPatient of local) {
    const existing = merged.get(localPatient.clientId);
    const hasValidServerId = Boolean(localPatient.serverId);
    if (!existing || (hasValidServerId && !existing.serverId)) {
      merged.set(localPatient.clientId, { patient: localPatient, serverId: localPatient.serverId ?? null });
    } else if (existing && !hasValidServerId) {
      // Keep existing (synced) record but merge local dirty sections
      const existingPatient = existing.patient as PatientLocal;
      if (localPatient.dirtySections?.length) {
        merged.set(localPatient.clientId, {
          patient: { ...existingPatient, ...localPatient, dirtySections: localPatient.dirtySections },
          serverId: existing.serverId,
        });
      }
    }
  }
  // 3. Server patients (from API fetch) ALWAYS take priority - they have the truth
  for (const patient of server) {
    merged.set(patient.clientId, { patient, serverId: patient._id });
  }
  return [...merged.values()].sort((a, b) => String(b.patient.updatedAt ?? "").localeCompare(String(a.patient.updatedAt ?? "")));
}

export function HomeClient({ role, initialPatients }: HomeClientProps) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<{ found: boolean; formatOk: boolean; patientId: string | null } | null>(null);
  const [suggestions, setSuggestions] = useState<Array<PatientView | PatientLocal>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [online, setOnline] = useState(true);
  const [lastRecord, setLastRecord] = useState<{ clientId: string; sectionId: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleteMultiple, setDeleteMultiple] = useState<Row[] | null>(null);

  const localPatients = useLiveQuery<PatientLocal[]>(
    () => (db.isOpen() ? listLocalPatients() : Promise.resolve([])),
    [],
  );

  const [serverPatients, setServerPatients] = useState<PatientView[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Subscribe to sync events to auto-refresh the patient list (debounced)
  useEffect(() => {
    let timeoutId: number | undefined;
    const unsubscribe = subscribeToSync(() => {
      if (timeoutId) window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        setRefreshKey((k) => k + 1);
      }, 300);
    });
    return () => {
      unsubscribe();
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, []);

  // Load server patients, re-triggered by refreshKey (sync events)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const response = await fetch("/api/patients?limit=1000");
      if (!response.ok) return;
      const body = await response.json();
      const server = Array.isArray(body.patients) ? (body.patients as PatientView[]) : [];
      if (!cancelled) setServerPatients(server);
      // Reconcile: drop local IndexedDB records that no longer exist on the
      // server (deleted remotely or on another device). Synced records are
      // identified by their serverId; unsynced drafts (no serverId) are kept.
      if (!cancelled && db.isOpen()) {
        const serverClientIds = new Set(server.map((p) => p.clientId));
        const local = await db.patients.toArray();
        for (const record of local) {
          const hasServerId = Boolean(record.serverId);
          const notOnServer = hasServerId && !serverClientIds.has(record.clientId);
          if (notOnServer) {
            await deleteLocalPatient(record.clientId);
          }
        }
      }
    };
    if (navigator.onLine) void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    startSyncEngine();
    searchRef.current?.focus();
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    void (async () => {
      const row = await db.meta.get("lastRecord");
      if (row?.value) setLastRecord(row.value as { clientId: string; sectionId: string });
    })();
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    const value = query.trim();
    // MRN lookups hit the API (names are encrypted at rest, so only MRNs are
    // searchable server-side); anything else is treated as a free-text name.
    if (!value || !isValidMrn(value)) {
      setLookup(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      const response = await fetch(`/api/patients/lookup?mrn=${encodeURIComponent(value.toUpperCase())}`);
      if (response.ok) setLookup(await response.json());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const mergedPatients = useMemo<Row[]>(
    () => mergePatients(initialPatients, localPatients ?? [], serverPatients),
    [initialPatients, localPatients, serverPatients],
  );

  const rows = useMemo<Row[]>(() => mergedPatients.slice(0, 50), [mergedPatients]);

  // Real-time search: empty query shows the recent records; otherwise filter
  // by MRN or by patient name as the user types. The pool is not capped at the
  // display limit so lookups can reach every patient.
  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mrnQuery = query.trim().toUpperCase();
    if (!q) return rows;
    const matches = mergedPatients.filter((row) => {
      const mrnStr = String(row.patient.mrn ?? "");
      const nameStr = String(row.patient.names ?? "");
      const mrnMatch = !mrnQuery || mrnStr.toUpperCase().includes(mrnQuery);
      const nameMatch = nameStr.toLowerCase().includes(q);
      return mrnMatch || nameMatch;
    });
    return matches;
  }, [mergedPatients, rows, query]);

  // Debounced name autocomplete: as the user types, suggest matching names.
  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const needle = value.toLowerCase();
      const matches = mergedPatients
        .map((row) => row.patient)
        .filter((patient) => (patient.names ?? "").toLowerCase().includes(needle))
        .slice(0, 8);
      setSuggestions(matches);
      setShowSuggestions(matches.length > 0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, mergedPatients]);

  const allSelected = visibleRows.length > 0 && visibleRows.every((row) => selected.has(row.patient.clientId));

  const toggleRow = (clientId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(clientId)) next.delete(clientId);
      else next.add(clientId);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) => {
      if (visibleRows.every((row) => prev.has(row.patient.clientId))) {
        return new Set();
      }
      return new Set(visibleRows.map((row) => row.patient.clientId));
    });
  };

  const openMrn = (event: React.FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    if (lookup?.found && lookup.patientId) {
      router.push(`/patients/${lookup.patientId}/identification`);
      return;
    }
    const normalized = value.toUpperCase();
    const local = (localPatients ?? []).find((patient) => patient.mrn === normalized);
    if (local) {
      router.push(`/patients/${local.clientId}/identification`);
      return;
    }
    const match = mergedPatients.find((row) => {
      const mrnStr = String(row.patient.mrn ?? "");
      const nameStr = String(row.patient.names ?? "");
      if (mrnStr.toUpperCase() === normalized) return true;
      return nameStr.toLowerCase().includes(value.toLowerCase());
    });
    if (match) {
      router.push(`/patients/${match.patient.clientId}/identification`);
      return;
    }
    searchRef.current?.focus();
    setCreateError(`No record found for ${value}.`);
  };

  const addNewPatient = async () => {
    setCreating(true);
    setCreateError("");
    try {
      const response = await fetch("/api/patients/auto-create", { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setCreateError(body.error ?? "Could not create the record.");
        setCreating(false);
        return;
      }
      router.push(`/patients/${body.patient.clientId}/identification`);
    } catch {
      setCreateError("Network error. Please try again.");
      setCreating(false);
    }
  };

  const deleteOne = (row: Row) => {
    setDeleteTarget(row);
  };

  const deleteSelected = () => {
    const chosen = visibleRows.filter((row) => selected.has(row.patient.clientId));
    if (chosen.length > 0) setDeleteMultiple(chosen);
  };

  const confirmDeleteOne = async () => {
    if (!deleteTarget) return;
    const row = deleteTarget;
    setBusy(true);
    try {
      if (row.serverId && online) {
        const response = await fetch(`/api/patients/${row.serverId}`, { method: "DELETE" });
        // "Record not found" (404) means it was already deleted on the
        // server - clean up local and treat it as a successful delete.
        if (response.ok || response.status === 404) {
          await deleteLocalPatient(row.patient.clientId);
        } else {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error ?? "Failed to delete record.");
        }
      } else {
        await deleteLocalPatient(row.patient.clientId);
      }
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(row.patient.clientId);
        return next;
      });
      setDeleteTarget(null);
    } catch (err) {
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteMultiple = async () => {
    if (!deleteMultiple) return;
    setBusy(true);
    try {
      for (const row of deleteMultiple) {
        if (row.serverId && online) {
          const response = await fetch(`/api/patients/${row.serverId}`, { method: "DELETE" });
          if (response.ok || response.status === 404) {
            // Already deleted on server -> just clean local
            await deleteLocalPatient(row.patient.clientId);
          } else {
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error ?? `Failed to delete ${row.patient.mrn}.`);
          }
        } else {
          await deleteLocalPatient(row.patient.clientId);
        }
      }
      setSelected(new Set());
      setDeleteMultiple(null);
    } catch (err) {
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const canEdit = role !== "viewer";
  const canDelete = role === "admin";

  const openSection = (clientId: string, sectionId: string) => {
    router.push(`/patients/${clientId}/${sectionId}`);
  };

  const openRecord = (clientId: string) => {
    openSection(clientId, "identification");
  };

  const handleRowClick = (event: React.MouseEvent<HTMLTableRowElement>, clientId: string) => {
    const target = event.target;
    if (target instanceof Element && target.closest("a, button, input, select, textarea, label")) {
      return;
    }
    if (window.getSelection()?.toString()) return;
    openRecord(clientId);
  };

  const handleRowKeyDown = (
    event: React.KeyboardEvent<HTMLTableRowElement>,
    clientId: string,
  ) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openRecord(clientId);
  };

  return (
    <main className="mx-auto max-w-6xl px-3 pb-6 pt-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <form
          onSubmit={openMrn}
          className="relative rounded-card border border-border bg-surface p-5 shadow-sm lg:col-span-2"
        >
          <label htmlFor="mrn-search" className="mb-2 block text-base font-semibold">
            Find a record by MRN or name
          </label>
          <div className="flex gap-2">
            <input
              ref={searchRef}
              id="mrn-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="KF100234 or name"
              autoComplete="off"
              className="w-full rounded border border-border bg-bg px-3 py-3 font-mono text-base"
            />
            <button type="submit" className="min-h-[48px] shrink-0 rounded bg-accent px-5 font-medium text-bg">
              Open
            </button>
          </div>
          {showSuggestions && suggestions.length > 0 && (
            <ul className="absolute z-20 mt-2 max-h-72 w-full overflow-auto rounded border border-border bg-surface shadow-lg">
              {suggestions.map((patient, index) => (
                <li key={patient.clientId ?? index}>
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left hover:bg-focus-tint"
                    onClick={() => router.push(`/patients/${patient.clientId}/identification`)}
                  >
                    <span className="block font-medium">{patient.names ?? "—"}</span>
                    <span className="block font-mono text-sm text-muted">{patient.mrn ?? ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lookup && !lookup.found && lookup.formatOk && query.trim() && (
            <p className="mt-1 text-muted">No record with this MRN yet.</p>
          )}
          {lookup && !lookup.formatOk && (
            <p className="mt-1 text-error">MRN format: {mrnFormatHint()}</p>
          )}
          {!online && (
            <p className="mt-1 flex items-center gap-1 text-muted">
              Offline: search uses records cached on this device.
            </p>
          )}
        </form>

        <div className="space-y-3">
          {canEdit && (
            <form onSubmit={(e) => { e.preventDefault(); addNewPatient(); }} className="rounded-card border border-border bg-surface p-5 shadow-sm">
              <label className="mb-2 block text-base font-semibold">
                New patient
              </label>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[48px] w-full rounded bg-accent px-4 font-medium text-bg disabled:opacity-60"
              >
                {creating ? "Creating..." : "Add New Patient"}
              </button>
              {createError && <p className="mt-2 text-error">{createError}</p>}
            </form>
          )}
          <button
            type="button"
            disabled={!lastRecord}
            onClick={() => lastRecord && router.push(`/patients/${lastRecord.clientId}/${lastRecord.sectionId}`)}
            className="min-h-[48px] w-full rounded border border-border bg-surface px-4 py-3 text-left font-medium hover:border-accent disabled:opacity-40"
          >
            Continue last record
            {!lastRecord && <span className="ml-2 font-normal text-muted">(none yet)</span>}
          </button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-0 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-none border border-accent bg-focus-tint px-3 py-2">
          <span className="font-medium">{selected.size} selected</span>
          {canDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void deleteSelected()}
              className="flex min-h-[36px] items-center gap-1.5 rounded-none border border-error px-2 text-error hover:bg-error/10 disabled:opacity-50"
            >
              <Trash2 size={14} /> Delete selected
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="flex min-h-[36px] items-center rounded-none border border-border px-2 text-muted hover:border-accent"
          >
            Clear selection
          </button>
        </div>
      )}

      <div className="mt-16 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-muted">
              <th className="w-8 py-2 pr-1">
                <label className="relative flex h-4 w-4 cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    aria-label="Select all records"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="peer sr-only"
                  />
                  <CheckboxIcon checked={allSelected} />
                </label>
              </th>
              <th className="py-2 pr-3 font-medium">MRN</th>
              <th className="py-2 pr-3 font-medium">Name</th>
              <th className="py-2 pr-3 font-medium">Sections</th>
              <th className="py-2 pr-3 font-medium">Last updated</th>
              <th className="py-2 pl-6 pr-0 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-3 text-muted">
                  {query.trim() ? "No records found." : "No records yet."}
                </td>
              </tr>
            )}
            {visibleRows.map((row) => {
              const complete = countCompleteSections((row.patient as PatientView).data ?? {});
              const updated = row.patient.updatedAt ? new Date(row.patient.updatedAt) : null;
              const isSelected = selected.has(row.patient.clientId);
              return (
                <tr
                  key={row.patient.clientId}
                  tabIndex={0}
                  onClick={(event) => handleRowClick(event, row.patient.clientId)}
                  onKeyDown={(event) => handleRowKeyDown(event, row.patient.clientId)}
                  className={`cursor-pointer border-b border-border transition-colors hover:bg-focus-tint focus-visible:bg-focus-tint ${
                    isSelected ? "bg-focus-tint" : ""
                  }`}
                >
                  <td className="py-2 pr-1">
                    <label className="relative flex h-4 w-4 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        aria-label={`Select record ${row.patient.mrn}`}
                        checked={isSelected}
                        onChange={() => toggleRow(row.patient.clientId)}
                        className="peer sr-only"
                      />
                      <CheckboxIcon checked={isSelected} />
                    </label>
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    <a href={`/patients/${row.patient.clientId}/identification`} className="hover:text-accent">
                      {row.patient.mrn}
                    </a>
                  </td>
                  <td className="py-2 pr-3">{row.patient.names ?? "-"}</td>
                  <td className="py-2 pr-3 font-mono">{complete}/9</td>
                  <td className="py-2 pr-3 text-muted">
                    {updated
                      ? updated.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                      : "-"}
                  </td>
                  <td className="py-2 pl-6 pr-0 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openSection(row.patient.clientId, "s9")}
                        title="Open 30-day follow-up"
                        className="min-h-[36px] whitespace-nowrap rounded-[5px] border border-accent px-3 text-sm font-medium text-accent hover:bg-focus-tint"
                      >
                        Follow_Up
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          aria-label={`Delete record ${row.patient.mrn}`}
                          title="Delete"
                          disabled={busy}
                          onClick={() => void deleteOne(row)}
                          className="flex h-9 w-9 items-center justify-center rounded-none border border-border text-muted hover:border-error hover:text-error disabled:opacity-50"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <DeleteConfirmationModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteOne}
        title="Delete Record"
        message={`Are you sure you want to delete ${deleteTarget?.patient.names ?? deleteTarget?.patient.mrn} (${deleteTarget?.patient.mrn})? An admin can restore it later.`}
        confirmText="Delete"
        cancelText="Cancel"
      />

      <DeleteConfirmationModal
        isOpen={!!deleteMultiple}
        onClose={() => setDeleteMultiple(null)}
        onConfirm={confirmDeleteMultiple}
        title="Delete Records"
        message={`Are you sure you want to delete ${deleteMultiple?.length} record${deleteMultiple?.length === 1 ? "" : "s"}? An admin can restore them later.`}
        confirmText="Delete"
        cancelText="Cancel"
      />
    </main>
  );
}