// 30-day follow-up day counting and per-day entries.
//
// Day 0 is the date of surgery (Section 6); day 30 is exactly 30 days later.
// The count starts only when the surgery date exists, so a patient entered
// late still lands on the correct post-operative day instead of restarting a
// fresh 30-day window from registration. Days 0-30 are the main follow-up
// period; days 31-35 are the extra phone-call window. Each calendar day stores
// its own s9 snapshot under data.s9_followup.daily[YYYY-MM-DD], and the flat s9
// fields mirror the latest saved day so reports and Excel exports keep working.

import { addDays, isoDay, toDate, toDayInput } from "./dates";
import { fieldsOf } from "@/config/fields";

export const FOLLOWUP_TOTAL_DAYS = 30;
export const FOLLOWUP_EXTRA_DAYS = 5;
export const FOLLOWUP_WINDOW_DAYS = FOLLOWUP_TOTAL_DAYS + FOLLOWUP_EXTRA_DAYS;

export interface FollowupAnchor {
  /** Calendar day the count starts on: the date of surgery (local midnight). */
  date: Date;
}

export type FollowupPhase = "no_anchor" | "before" | "countdown" | "due" | "phone" | "closed";

function startOfDay(value: Date | string): Date | null {
  if (typeof value === "string") {
    // Parse YYYY-MM-DD as a local calendar day, not UTC midnight.
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = toDate(value);
  if (!parsed) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function dayIndex(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/** The date of surgery used to start the follow-up count, or null when unset. */
export function followupAnchor(
  data: Record<string, any> | null | undefined,
): FollowupAnchor | null {
  const surgery = startOfDay(data?.s6_intraop?.surgeryDate);
  return surgery ? { date: surgery } : null;
}

/** Days elapsed since surgery (day 0 = the date of surgery). */
export function followupDayNumber(
  anchor: FollowupAnchor | Date,
  date: Date | string,
): number {
  const base = anchor instanceof Date ? startOfDay(anchor) : startOfDay(anchor.date);
  const target = startOfDay(date);
  if (!base || !target) return 0;
  return dayIndex(target) - dayIndex(base);
}

/** Calendar date of day N (day 0 = the date of surgery). */
export function followupDayDate(anchor: FollowupAnchor | Date, day: number): Date {
  const base = anchor instanceof Date ? anchor : anchor.date;
  return addDays(base, day);
}

/** Storage key for day N in the daily map. */
export function followupDayKey(anchor: FollowupAnchor | Date, day: number): string {
  return isoDay(followupDayDate(anchor, day))!;
}

/** Today's day number, or null when the count has no anchor. */
export function currentFollowupDay(
  anchor: FollowupAnchor | null,
  today: Date | string,
): number | null {
  if (!anchor) return null;
  return followupDayNumber(anchor, today);
}

/** Days that can be opened for entry: surgery day through today, capped at 35. */
export function maxEditableFollowupDay(currentDay: number | null): number {
  if (currentDay === null) return 0;
  return Math.min(Math.max(currentDay, 0), FOLLOWUP_WINDOW_DAYS);
}

export function followupPhase(currentDay: number | null): FollowupPhase {
  if (currentDay === null) return "no_anchor";
  if (currentDay < 0) return "before";
  if (currentDay < FOLLOWUP_TOTAL_DAYS) return "countdown";
  if (currentDay === FOLLOWUP_TOTAL_DAYS) return "due";
  if (currentDay <= FOLLOWUP_WINDOW_DAYS) return "phone";
  return "closed";
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

/** True when at least one clinical s9 field has a value. */
export function followupEntryHasData(entry: Record<string, any> | null | undefined): boolean {
  if (!entry) return false;
  return fieldsOf("s9").some(
    (field) =>
      hasValue(entry[field.key]) ||
      (field.other ? hasValue(entry[`${field.key}Other`]) : false),
  );
}

/** A clean, complete s9 field object (missing values become null). */
export function followupFieldsFromEntry(
  entry: Record<string, any> | null | undefined,
): Record<string, any> {
  const source = entry ?? {};
  const out: Record<string, any> = {};
  for (const field of fieldsOf("s9")) {
    let value = source[field.key] ?? null;
    if (field.kind === "date") {
      // Same normalisation the other sections use so a saved date is not
      // rendered as an empty <input type="date"> after navigating back.
      value = toDayInput(value);
    }
    out[field.key] = value;
    if (field.other) out[`${field.key}Other`] = source[`${field.key}Other`] ?? null;
  }
  return out;
}

/** The daily map stored inside s9_followup. */
export function followupDailyEntries(
  data: Record<string, any> | null | undefined,
): Record<string, Record<string, any>> {
  const daily = data?.s9_followup?.daily;
  if (!daily || typeof daily !== "object" || Array.isArray(daily)) return {};
  return daily as Record<string, Record<string, any>>;
}

/** Entry for a specific day, or null when that day has not been saved. */
export function followupEntryForDay(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
  day: number,
): Record<string, any> | null {
  const entry = entries[followupDayKey(anchor, day)];
  return entry && followupEntryHasData(entry) ? followupFieldsFromEntry(entry) : null;
}

/**
 * Entry to show in the form: the saved day, or the old flat s9 values when
 * daily tracking has not started yet. Showing the old values on the opened day
 * keeps pre-upgrade records from looking blank; the first edit saves them as
 * that day's entry.
 */
export function followupFormEntry(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
  day: number,
  legacyFlat: Record<string, any> | null | undefined,
): Record<string, any> {
  const exact = followupEntryForDay(entries, anchor, day);
  if (exact) return exact;
  if (Object.keys(entries).length === 0) {
    const legacy = followupFieldsFromEntry(legacyFlat);
    if (followupEntryHasData(legacy)) return legacy;
  }
  return followupFieldsFromEntry({});
}

/** Latest day (0-35) with saved data, or null. */
export function latestFollowupEntryDay(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
): number | null {
  let latest: number | null = null;
  for (let day = 0; day <= FOLLOWUP_WINDOW_DAYS; day += 1) {
    if (followupEntryHasData(entries[followupDayKey(anchor, day)])) latest = day;
  }
  return latest;
}

/** The previous day's entry when it has data; used by "Nothing changed". */
export function previousFollowupEntry(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
  day: number,
): { day: number; entry: Record<string, any> } | null {
  if (day <= 0) return null;
  const entry = entries[followupDayKey(anchor, day - 1)];
  if (!entry || !followupEntryHasData(entry)) return null;
  return { day: day - 1, entry: followupFieldsFromEntry(entry) };
}

/** Day opened by default: today, or the latest saved day after the window. */
export function defaultFollowupDay(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
  currentDay: number | null,
  legacyFlat: Record<string, any> | null | undefined,
): number {
  const maxDay = maxEditableFollowupDay(currentDay);
  const hasLegacy = followupEntryHasData(followupFieldsFromEntry(legacyFlat));
  if (Object.keys(entries).length === 0 && hasLegacy) {
    return Math.min(FOLLOWUP_TOTAL_DAYS, maxDay);
  }
  if (currentDay !== null && currentDay >= 0 && currentDay <= FOLLOWUP_WINDOW_DAYS) {
    return currentDay;
  }
  const latest = latestFollowupEntryDay(entries, anchor);
  if (latest !== null) return Math.min(latest, maxDay);
  return maxDay;
}

/**
 * The flat s9 fields shown in reports/export: the latest saved day's snapshot.
 * When no daily entry exists, the original (legacy) flat values are kept.
 */
export function mirrorFollowupFlat(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
  legacyFlat: Record<string, any> | null | undefined,
): Record<string, any> {
  const latest = latestFollowupEntryDay(entries, anchor);
  if (latest !== null) {
    return followupFieldsFromEntry(entries[followupDayKey(anchor, latest)]);
  }
  return followupFieldsFromEntry(legacyFlat);
}

/** The full s9_followup object (flat mirror + daily history). */
export function buildFollowupSection(
  entries: Record<string, Record<string, any>>,
  anchor: FollowupAnchor,
  legacyFlat: Record<string, any> | null | undefined,
): Record<string, any> {
  return {
    ...mirrorFollowupFlat(entries, anchor, legacyFlat),
    daily: entries,
  };
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Drops unknown keys, empty days, and malformed date keys before storage. */
export function sanitizeFollowupDaily(
  daily: unknown,
): Record<string, Record<string, any>> {
  if (!daily || typeof daily !== "object" || Array.isArray(daily)) return {};
  const out: Record<string, Record<string, any>> = {};
  let kept = 0;
  for (const [dateKey, value] of Object.entries(daily as Record<string, unknown>)) {
    if (!DAY_KEY.test(dateKey)) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const entry = followupFieldsFromEntry(value as Record<string, any>);
    if (!followupEntryHasData(entry)) continue;
    out[dateKey] = entry;
    kept += 1;
    if (kept >= 400) break;
  }
  return out;
}

export interface InitialFollowupState {
  anchor: FollowupAnchor | null;
  day: number;
  daily: Record<string, Record<string, any>>;
  sectionData: Record<string, any>;
}

/** Initial form state for a record opened directly on the s9 section. */
export function initialFollowupState(
  data: Record<string, any> | null | undefined,
  today: Date | string,
): InitialFollowupState {
  const anchor = followupAnchor(data);
  const daily = followupDailyEntries(data);
  const legacy = data?.s9_followup ?? {};
  if (!anchor) {
    return {
      anchor: null,
      day: 0,
      daily,
      sectionData: followupFieldsFromEntry(legacy),
    };
  }
  const currentDay = currentFollowupDay(anchor, today);
  const day = Math.min(
    defaultFollowupDay(daily, anchor, currentDay, legacy),
    maxEditableFollowupDay(currentDay),
  );
  return {
    anchor,
    day,
    daily,
    sectionData: followupFormEntry(daily, anchor, day, legacy),
  };
}
