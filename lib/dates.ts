// Date helpers shared by client and server.

export function toDate(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isoDay(date: Date | string | null | undefined): string | null {
  const d = toDate(date);
  if (!d) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Normalises any stored date value into the `YYYY-MM-DD` string that
 * `<input type="date">` requires.
 *
 * Mongo stores these fields as BSON Dates, so they come back over JSON as
 * full ISO datetimes (`2026-07-12T00:00:00.000Z`). Browsers reject that
 * format and render an empty date input, which made saved dates look
 * unsaved after navigating away and back.
 *
 * Timezone-safe: the `YYYY-MM-DD` prefix of a string is used verbatim, so a
 * date is never shifted a day by the client's UTC offset.
 */
export function toDayInput(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return isoDay(value);
  }

  if (typeof value === "string") {
    // Already a plain day.
    const plain = /^(\d{4}-\d{2}-\d{2})$/.exec(value);
    if (plain) return plain[1];
    // ISO datetime (or Mongo BSON string): keep the calendar day as written.
    const prefix = /^(\d{4}-\d{2}-\d{2})T/.exec(value);
    if (prefix) return prefix[1];
    // Any other parseable string falls back to local date parts.
    return isoDay(value);
  }

  if (typeof value === "number") return isoDay(new Date(value));
  return null;
}

export function formatDay(date: Date | string | null | undefined): string {
  const d = toDate(date);
  if (!d) return "-";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function addDays(date: Date | string, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Follow-up call window: discharge date + 25 to +35 days. */
export function callWindow(dischargeDate: Date | string | null | undefined): { from: Date; to: Date } | null {
  const d = toDate(dischargeDate);
  if (!d) return null;
  return { from: addDays(d, 25), to: addDays(d, 35) };
}

export function isBefore(a: Date | string | null | undefined, b: Date | string | null | undefined): boolean {
  const first = toDate(a);
  const second = toDate(b);
  if (!first || !second) return false;
  return first.getTime() < second.getTime();
}