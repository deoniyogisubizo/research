import { describe, expect, it } from "vitest";
import { mergeSection, applyConflictChoices, backoffDelayMs, planBatches } from "@/lib/sync";

const BASE = { residence: "Kigali", insurance: "Mutuelle de Sante", occupation: null };
const NOW = 1_700_000_000_000;
const HOUR = 3_600_000;

describe("three-way section merge", () => {
  it("keeps local changes when the server did not touch the field", () => {
    const result = mergeSection(
      { data: { ...BASE, residence: "Southern" }, updatedAt: NOW, base: BASE },
      { data: BASE, updatedAt: NOW + HOUR, base: BASE },
    );
    expect(result.data.residence).toBe("Southern");
    expect(result.conflicts).toHaveLength(0);
  });

  it("keeps server changes when the local copy did not touch the field", () => {
    const result = mergeSection(
      { data: BASE, updatedAt: NOW, base: BASE },
      { data: { ...BASE, insurance: "RSSB/RAMA" }, updatedAt: NOW + HOUR, base: BASE },
    );
    expect(result.data.insurance).toBe("RSSB/RAMA");
    expect(result.conflicts).toHaveLength(0);
  });

  it("merges edits on different fields from both sides", () => {
    const result = mergeSection(
      { data: { ...BASE, residence: "Western" }, updatedAt: NOW, base: BASE },
      { data: { ...BASE, occupation: "Student" }, updatedAt: NOW + HOUR, base: BASE },
    );
    expect(result.data.residence).toBe("Western");
    expect(result.data.occupation).toBe("Student");
    expect(result.conflicts).toHaveLength(0);
  });

  it("reports a conflict when both sides changed the same field", () => {
    const result = mergeSection(
      { data: { ...BASE, residence: "Northern" }, updatedAt: NOW, base: BASE },
      { data: { ...BASE, residence: "Eastern" }, updatedAt: NOW + HOUR, base: BASE },
    );
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({
      key: "residence",
      localValue: "Northern",
      serverValue: "Eastern",
    });
  });

  it("adds a field only one side filled", () => {
    const result = mergeSection(
      { data: { ...BASE, maritalStatus: "Single" }, updatedAt: NOW, base: BASE },
      { data: BASE, updatedAt: NOW + HOUR, base: BASE },
    );
    expect(result.data.maritalStatus).toBe("Single");
  });

  it("without a baseline the newer section wins", () => {
    const result = mergeSection(
      { data: { residence: "Northern" }, updatedAt: NOW, base: null },
      { data: { residence: "Southern" }, updatedAt: NOW + HOUR },
    );
    expect(result.data.residence).toBe("Southern");
  });

  it("without a baseline equal timestamps that disagree are conflicts", () => {
    const result = mergeSection(
      { data: { residence: "Northern" }, updatedAt: NOW, base: null },
      { data: { residence: "Southern" }, updatedAt: NOW },
    );
    expect(result.conflicts).toHaveLength(1);
  });

  it("applies the user's choice to every conflict", () => {
    const merged = mergeSection(
      { data: { residence: "Northern" }, updatedAt: NOW, base: {} },
      { data: { residence: "Southern" }, updatedAt: NOW + HOUR, base: {} },
    );
    const resolved = applyConflictChoices(merged, { residence: "local" });
    expect(resolved.residence).toBe("Northern");
  });
});

describe("retry backoff", () => {
  it("grows exponentially and caps at 60 s", () => {
    expect(backoffDelayMs(0)).toBe(1000);
    expect(backoffDelayMs(1)).toBe(2000);
    expect(backoffDelayMs(2)).toBe(4000);
    expect(backoffDelayMs(10)).toBe(60_000);
  });
});

describe("batch planning", () => {
  it("groups operations by section", () => {
    const batches = planBatches([
      { section: "s1", id: 1 },
      { section: "s2", id: 2 },
      { section: "s1", id: 3 },
    ]);
    expect(batches.get("s1")).toHaveLength(2);
    expect(batches.get("s2")).toHaveLength(1);
  });
});