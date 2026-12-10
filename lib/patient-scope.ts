// Record lifecycle scopes. Kept free of mongoose/db imports so the mapping can
// be unit-tested without a database.

export type PatientScope = "active" | "archived" | "deleted" | "open" | "all";

/**
 * Mongo filter for a scope.
 *
 * `{ field: null }` matches both null and *missing*, which matters here:
 * documents written before `archivedAt` existed have no value at all and must
 * still count as active. `{ $ne: null }` matches only documents where the field
 * is present and non-null.
 */
export function scopeFilter(scope: PatientScope): Record<string, unknown> {
  switch (scope) {
    case "archived":
      return { deletedAt: null, archivedAt: { $ne: null } };
    case "deleted":
      return { deletedAt: { $ne: null } };
    case "open":
      return { deletedAt: null };
    case "all":
      return {};
    case "active":
    default:
      return { deletedAt: null, archivedAt: null };
  }
}

/** Which lifecycle bucket a record belongs to, from its timestamps. */
export function recordScope(record: {
  deletedAt?: string | Date | null;
  archivedAt?: string | Date | null;
}): "active" | "archived" | "deleted" {
  if (record.deletedAt) return "deleted";
  if (record.archivedAt) return "archived";
  return "active";
}