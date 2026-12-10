import { describe, expect, it } from "vitest";
import { toDayInput, isoDay } from "@/lib/dates";

// Mongo stores date fields as BSON Dates, so they arrive over JSON as full ISO
// datetimes. <input type="date"> only accepts YYYY-MM-DD; before the fix those
// values were dropped and the field rendered empty after navigating back.
describe("toDayInput", () => {
  it("passes through a plain day string", () => {
    expect(toDayInput("2026-07-12")).toBe("2026-07-12");
  });

  it("strips the time part of an ISO datetime (the Mongo shape)", () => {
    expect(toDayInput("2026-07-12T00:00:00.000Z")).toBe("2026-07-12");
  });

  it("converts a Date object", () => {
    expect(toDayInput(new Date(2026, 6, 12))).toBe("2026-07-12");
  });

  it("keeps the calendar day regardless of UTC offset", () => {
    // UTC midnight rendered in a negative-offset zone would shift a day back if
    // parsed through local date parts.
    expect(toDayInput("2026-01-01T00:00:00.000Z")).toBe("2026-01-01");
    expect(toDayInput("2026-12-31T00:00:00.000Z")).toBe("2026-12-31");
  });

  it("accepts a timestamp number", () => {
    const ts = new Date(2026, 0, 5).getTime();
    expect(toDayInput(ts)).toBe(isoDay(new Date(ts)));
  });

  it("returns null for empty values", () => {
    expect(toDayInput(null)).toBeNull();
    expect(toDayInput(undefined)).toBeNull();
    expect(toDayInput("")).toBeNull();
    expect(toDayInput(new Date("not a date"))).toBeNull();
    expect(toDayInput(42)).toBe("1970-01-01");
  });

  it("falls back to isoDay for other parseable strings", () => {
    expect(toDayInput("July 12, 2026")).toBe("2026-07-12");
  });
});