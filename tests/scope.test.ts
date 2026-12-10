import { describe, expect, it } from "vitest";
import { scopeFilter, recordScope, type PatientScope } from "@/lib/patient-scope";

describe("scopeFilter", () => {
  it("active excludes archived and deleted", () => {
    expect(scopeFilter("active")).toEqual({ deletedAt: null, archivedAt: null });
  });
  it("archived keeps non-deleted records that carry a timestamp", () => {
    expect(scopeFilter("archived")).toEqual({ deletedAt: null, archivedAt: { $ne: null } });
  });
  it("deleted is the mirror image", () => {
    expect(scopeFilter("deleted")).toEqual({ deletedAt: { $ne: null } });
  });
  it("open returns everything not deleted (used for reconciliation)", () => {
    expect(scopeFilter("open")).toEqual({ deletedAt: null });
  });
  it("all is unfiltered", () => {
    expect(scopeFilter("all")).toEqual({});
  });
  it("falls back to active for an unknown scope", () => {
    expect(scopeFilter("nonsense" as PatientScope)).toEqual({ deletedAt: null, archivedAt: null });
  });
});

// Local-only drafts have no timestamps at all and must land in the active queue.
describe("recordScope", () => {
  it("puts an unsynced draft in active", () => {
    expect(recordScope({})).toBe("active");
    expect(recordScope({ archivedAt: null, deletedAt: null })).toBe("active");
  });
  it("reads the timestamps", () => {
    expect(recordScope({ archivedAt: "2026-12-01T00:00:00.000Z" })).toBe("archived");
    expect(recordScope({ deletedAt: "2026-12-02T00:00:00.000Z" })).toBe("deleted");
  });
  it("prefers deleted when both are set", () => {
    expect(recordScope({ archivedAt: "2026-12-01T00:00:00.000Z", deletedAt: "2026-12-02T00:00:00.000Z" })).toBe("deleted");
  });
});

// Regression: a cached IndexedDB copy of a deleted record used to have no
// deletedAt at all, so every reload filed it under Active and the record
// appeared to resurrect after being deleted or purged.
describe("cached local copies keep the server's lifecycle", () => {
  it("a local copy of a deleted record is filed as deleted, not active", () => {
    const localCopy = { clientId: "C0001", serverId: "abc", deletedAt: "2026-12-02T00:00:00.000Z" };
    expect(recordScope(localCopy)).toBe("deleted");
  });

  it("a local copy of an archived record is filed as archived, not active", () => {
    const localCopy = { clientId: "C0002", serverId: "def", archivedAt: "2026-12-01T00:00:00.000Z" };
    expect(recordScope(localCopy)).toBe("archived");
  });

  it("a local copy with no lifecycle timestamps is still a live draft", () => {
    expect(recordScope({ clientId: "C0003" })).toBe("active");
  });

  it("inheriting a null timestamp does not resurrect an archived record", () => {
    // Reconciliation writes back explicit nulls; a null archivedAt must mean active.
    expect(recordScope({ clientId: "C0004", archivedAt: null, deletedAt: null })).toBe("active");
  });
});
