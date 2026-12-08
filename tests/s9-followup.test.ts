import { describe, expect, it } from "vitest";
import {
  FOLLOWUP_TOTAL_DAYS,
  FOLLOWUP_WINDOW_DAYS,
  buildFollowupSection,
  currentFollowupDay,
  defaultFollowupDay,
  followupAnchor,
  followupDayDate,
  followupDayKey,
  followupDayNumber,
  followupEntryHasData,
  followupFieldsFromEntry,
  followupFormEntry,
  followupPhase,
  initialFollowupState,
  latestFollowupEntryDay,
  maxEditableFollowupDay,
  mirrorFollowupFlat,
  previousFollowupEntry,
  sanitizeFollowupDaily,
} from "@/lib/s9-followup";
import { computeSectionStatus } from "@/lib/sections";
import { isoDay } from "@/lib/dates";

const surgeryData = { s6_intraop: { surgeryDate: "2026-01-10" } };
const anchor = followupAnchor(surgeryData)!;

describe("follow-up anchor", () => {
  it("uses the date of surgery", () => {
    expect(isoDay(anchor.date)).toBe("2026-01-10");
  });

  it("waits for the surgery date instead of restarting at registration", () => {
    expect(followupAnchor({})).toBeNull();
    expect(followupAnchor({ s6_intraop: { surgeryDate: null } })).toBeNull();
  });
});

describe("follow-up day math", () => {
  it("counts day 0 on the surgery date", () => {
    expect(followupDayNumber(anchor, "2026-01-10")).toBe(0);
    expect(followupDayNumber(anchor, "2026-01-20")).toBe(10);
    expect(followupDayNumber(anchor, "2026-01-09")).toBe(-1);
  });

  it("maps day numbers back to dates and keys", () => {
    expect(isoDay(followupDayDate(anchor, 0))).toBe("2026-01-10");
    expect(isoDay(followupDayDate(anchor, 30))).toBe("2026-02-09");
    expect(isoDay(followupDayDate(anchor, 35))).toBe("2026-02-14");
    expect(followupDayKey(anchor, 1)).toBe("2026-01-11");
  });

  it("reports the current post-op day and caps the editable day at 35", () => {
    expect(currentFollowupDay(anchor, "2026-02-09")).toBe(30);
    expect(maxEditableFollowupDay(30)).toBe(30);
    expect(maxEditableFollowupDay(90)).toBe(FOLLOWUP_WINDOW_DAYS);
    expect(maxEditableFollowupDay(-4)).toBe(0);
    expect(maxEditableFollowupDay(null)).toBe(0);
  });

  it("labels the 30-day and extra 5-day phases", () => {
    expect(followupPhase(null)).toBe("no_anchor");
    expect(followupPhase(-1)).toBe("before");
    expect(followupPhase(0)).toBe("countdown");
    expect(followupPhase(29)).toBe("countdown");
    expect(followupPhase(30)).toBe("due");
    expect(followupPhase(31)).toBe("phone");
    expect(followupPhase(35)).toBe("phone");
    expect(followupPhase(36)).toBe("closed");
    expect(FOLLOWUP_TOTAL_DAYS).toBe(30);
    expect(FOLLOWUP_WINDOW_DAYS).toBe(35);
  });
});

describe("per-day entries", () => {
  const day1 = followupDayKey(anchor, 1);
  const day2 = followupDayKey(anchor, 2);
  const day30 = followupDayKey(anchor, 30);
  const entries = {
    [day1]: { vitalStatus30d: "Alive", nyha30d: "I" },
    [day2]: { vitalStatus30d: "Alive", nyha30d: "II", readmission30d: false },
    [day30]: { vitalStatus30d: "Alive", nyha30d: "III" },
  };

  it("recognizes a day that has clinical data", () => {
    expect(followupEntryHasData(entries[day1])).toBe(true);
    expect(followupEntryHasData({ vitalStatus30d: null })).toBe(false);
    expect(followupEntryHasData({ vitalStatus30d: "Alive" })).toBe(true);
  });

  it("returns a clean full field object", () => {
    const entry = followupFieldsFromEntry({ vitalStatus30d: "Alive" });
    expect(entry.vitalStatus30d).toBe("Alive");
    expect(entry.deceasedDate).toBeNull();
    expect(entry.readmissionCauseOther).toBeNull();
  });

  it("copies the exact previous day", () => {
    const previous = previousFollowupEntry(entries, anchor, 2)!;
    expect(previous.day).toBe(1);
    expect(previous.entry.nyha30d).toBe("I");
    expect(previousFollowupEntry(entries, anchor, 1)).toBeNull();
  });

  it("finds the latest saved day", () => {
    expect(latestFollowupEntryDay(entries, anchor)).toBe(30);
  });

  it("mirrors the latest saved day into the flat fields", () => {
    const flat = mirrorFollowupFlat(entries, anchor, {});
    expect(flat.vitalStatus30d).toBe("Alive");
    expect(flat.nyha30d).toBe("III");
  });

  it("keeps legacy flat values when there are no daily entries", () => {
    const flat = mirrorFollowupFlat({}, anchor, { vitalStatus30d: "Deceased" });
    expect(flat.vitalStatus30d).toBe("Deceased");
    expect(flat.nyha30d).toBeNull();
  });

  it("opens today's post-op day, or the latest day after the window", () => {
    expect(defaultFollowupDay({}, anchor, 0, {})).toBe(0);
    expect(defaultFollowupDay(entries, anchor, 12, {})).toBe(12);
    expect(defaultFollowupDay(entries, anchor, 60, {})).toBe(30);
    expect(defaultFollowupDay({}, anchor, 60, { vitalStatus30d: "Alive" })).toBe(30);
    expect(defaultFollowupDay({}, anchor, 60, {})).toBe(35);
  });

  it("mirrors day 0 when it is the only saved day", () => {
    const day0 = followupDayKey(anchor, 0);
    const flat = mirrorFollowupFlat({ [day0]: { vitalStatus30d: "Alive" } }, anchor, {});
    expect(flat.vitalStatus30d).toBe("Alive");
  });

  it("shows legacy flat values until daily tracking starts", () => {
    const legacy = { vitalStatus30d: "Deceased" };
    expect(followupFormEntry({}, anchor, 10, legacy).vitalStatus30d).toBe("Deceased");
    expect(followupFormEntry({}, anchor, 30, legacy).vitalStatus30d).toBe("Deceased");
    // Once any day is saved, each day shows only its own entry.
    expect(followupFormEntry(entries, anchor, 29, legacy).vitalStatus30d).toBeNull();
  });

  it("builds the section with a flat mirror and the daily history", () => {
    const section = buildFollowupSection(entries, anchor, {});
    expect(section.vitalStatus30d).toBe("Alive");
    expect(section.nyha30d).toBe("III");
    expect(section.daily[day2].nyha30d).toBe("II");
    expect(section.daily[day1].nyha30d).toBe("I");
  });

  it("builds initial state for a record opened on s9", () => {
    const state = initialFollowupState(
      { ...surgeryData, s9_followup: { daily: entries } },
      "2026-01-12",
    );
    expect(state.day).toBe(2);
    expect(state.sectionData.vitalStatus30d).toBe("Alive");
    expect(state.sectionData.nyha30d).toBe("II");
    expect(state.daily[day1].vitalStatus30d).toBe("Alive");
  });

  it("opens the correct remaining day for a patient registered late", () => {
    const state = initialFollowupState(
      { ...surgeryData, s9_followup: { daily: {} } },
      "2026-01-30",
    );
    expect(state.day).toBe(20);
    expect(FOLLOWUP_TOTAL_DAYS - state.day).toBe(10);
  });

  it("has no countdown until the surgery date is entered", () => {
    const state = initialFollowupState({ s9_followup: { daily: {} } }, "2026-01-30");
    expect(state.anchor).toBeNull();
    expect(state.day).toBe(0);
  });
});

describe("daily sanitizing", () => {
  it("keeps known fields and drops unknown or empty entries", () => {
    const clean = sanitizeFollowupDaily({
      "2026-01-10": { vitalStatus30d: "Alive", notAField: "x" },
      "2026-01-11": { vitalStatus30d: null },
      "not-a-date": { vitalStatus30d: "Alive" },
    });
    expect(clean["2026-01-10"].vitalStatus30d).toBe("Alive");
    expect((clean["2026-01-10"] as any).notAField).toBeUndefined();
    expect(clean["2026-01-11"]).toBeUndefined();
    expect(clean["not-a-date"]).toBeUndefined();
  });
});

describe("section status with daily entries", () => {
  it("does not mark s9 complete for an empty daily map", () => {
    expect(computeSectionStatus("s9", { s9_followup: { daily: {} } })).toBe("not_started");
  });

  it("keeps s9 in progress until every field in the day is filled", () => {
    expect(
      computeSectionStatus("s9", {
        s9_followup: { daily: { "2026-01-10": { vitalStatus30d: "Alive" } } },
      }),
    ).toBe("in_progress");
  });
});
