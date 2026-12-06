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