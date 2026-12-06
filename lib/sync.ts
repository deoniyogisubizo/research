// Offline sync primitives. This module is pure (no IndexedDB, no network) so
// the merge rules can be unit-tested; the browser engine lives in
// lib/offline/sync-engine.ts.

export interface SectionSnapshot {
  data: Record<string, any>;
  /** Section-level timestamp (ms) used to decide which side is newer. */
  updatedAt: number;
  /** Last snapshot the client successfully synced (3-way merge baseline). */
  base?: Record<string, any> | null;
}

export interface FieldConflict {
  key: string;
  localValue: unknown;
  serverValue: unknown;
}

export interface MergeResult {
  data: Record<string, any>;
  conflicts: FieldConflict[];
  winner: "local" | "server" | "mixed";
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Three-way merge of one section. Rules:
 * - a field only changed on one side keeps that side's value
 * - a field changed on both sides to different values is a conflict
 * - with no baseline, the newer sectionUpdatedAt wins and equal timestamps
 *   that disagree are reported as conflicts instead of silently overwriting
 */
export function mergeSection(
  local: SectionSnapshot,
  server: SectionSnapshot,
): MergeResult {
  const base = local.base ?? null;
  const keys = new Set([
    ...Object.keys(local.data ?? {}),
    ...Object.keys(server.data ?? {}),
    ...(base ? Object.keys(base) : []),
  ]);
  const merged: Record<string, any> = {};
  const conflicts: FieldConflict[] = [];
  let localWins = 0;
  let serverWins = 0;

  for (const key of keys) {
    const localValue = (local.data ?? {})[key] ?? null;
    const serverValue = (server.data ?? {})[key] ?? null;
    const baseValue = base ? base[key] ?? null : null;

    if (sameValue(localValue, serverValue)) {
      merged[key] = localValue;
      continue;
    }
    const localChanged = base ? !sameValue(localValue, baseValue) : true;
    const serverChanged = base ? !sameValue(serverValue, baseValue) : true;

    if (base && localChanged && serverChanged) {
      conflicts.push({ key, localValue, serverValue });
      continue;
    }
    if (base && localChanged && !serverChanged) {
      merged[key] = localValue;
      localWins += 1;
      continue;
    }
    if (base && serverChanged && !localChanged) {
      merged[key] = serverValue;
      serverWins += 1;
      continue;
    }
    // No baseline: newest section wins; ties that disagree become conflicts.
    if (server.updatedAt > local.updatedAt) {
      merged[key] = serverValue;
      serverWins += 1;
    } else if (local.updatedAt > server.updatedAt) {
      merged[key] = localValue;
      localWins += 1;
    } else {
      conflicts.push({ key, localValue, serverValue });
    }
  }

  const winner: MergeResult["winner"] =
    conflicts.length > 0
      ? "mixed"
      : serverWins > 0 && localWins === 0
        ? "server"
        : localWins > 0 && serverWins === 0
          ? "local"
          : "mixed";
  return { data: merged, conflicts, winner };
}

/** Applies the user's choice for each conflict and produces the final value. */
export function applyConflictChoices(
  merge: MergeResult,
  choices: Record<string, "local" | "server">,
): Record<string, any> {
  const data = { ...merge.data };
  for (const conflict of merge.conflicts) {
    const choice = choices[conflict.key] ?? "server";
    data[conflict.key] = choice === "local" ? conflict.localValue : conflict.serverValue;
  }
  return data;
}

export function backoffDelayMs(attempt: number): number {
  const base = 1000;
  const max = 60_000;
  return Math.min(base * 2 ** Math.max(0, attempt), max);
}

/** Groups field-level operations into per-section batches to minimise writes. */
export function planBatches<T extends { section: string }>(operations: T[]): Map<string, T[]> {
  const batches = new Map<string, T[]>();
  for (const op of operations) {
    const list = batches.get(op.section) ?? [];
    list.push(op);
    batches.set(op.section, list);
  }
  return batches;
}