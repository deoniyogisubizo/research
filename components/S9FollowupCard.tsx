"use client";

// Visible timeline card at the top of the 30-day follow-up section. It shows
// where the patient is today (day 1-30, the extra 5 phone days, or closed),
// lets the clerk open any past day, and copies yesterday's data forward.

import { useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  PhoneCall,
  TriangleAlert,
} from "lucide-react";
import { formatDay } from "@/lib/dates";
import {
  FOLLOWUP_TOTAL_DAYS,
  FOLLOWUP_WINDOW_DAYS,
  followupDayDate,
  followupPhase,
  type FollowupAnchor,
  type FollowupPhase,
} from "@/lib/s9-followup";

interface S9FollowupCardProps {
  anchor: FollowupAnchor | null;
  /** Today's day number (may be < 1 or > 35). */
  currentDay: number | null;
  /** Day currently open in the form. */
  day: number;
  /** Highest day the clerk may open (today, capped at 35). */
  maxDay: number;
  hasCurrentData: boolean;
  canCopyPrevious: boolean;
  onSelectDay: (day: number) => void;
  onCopyPrevious: () => void;
}

export function S9FollowupCard({
  anchor,
  currentDay,
  day,
  maxDay,
  hasCurrentData,
  canCopyPrevious,
  onSelectDay,
  onCopyPrevious,
}: S9FollowupCardProps) {
  const [confirming, setConfirming] = useState(false);
  const phase = followupPhase(currentDay);

  useEffect(() => {
    setConfirming(false);
  }, [day]);

  const dueDate = anchor ? followupDayDate(anchor, FOLLOWUP_TOTAL_DAYS) : null;
  const closeDate = anchor ? followupDayDate(anchor, FOLLOWUP_WINDOW_DAYS) : null;
  const selectedDate = anchor ? followupDayDate(anchor, day) : null;
  const progress = Math.min(Math.max(currentDay ?? 0, 0), FOLLOWUP_WINDOW_DAYS);
  const progressPercent = (progress / FOLLOWUP_WINDOW_DAYS) * 100;
  const inPhoneWindow = phase === "phone" || phase === "closed";

  const content = cardContent(phase, anchor, currentDay, dueDate, closeDate);
  const Icon = content.icon;

  const handleCopy = () => {
    if (hasCurrentData) setConfirming(true);
    else onCopyPrevious();
  };

  return (
    <section
      className={`mb-4 rounded-card border bg-surface p-4 shadow-sm ${
        content.borderClass
      }`}
      aria-label="30-day follow-up timeline"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] uppercase tracking-wide text-muted">Follow-up timeline</p>
          <h2
            className="mt-0.5 flex items-center gap-2 text-[20px] font-semibold text-[var(--text)]"
            aria-live="polite"
          >
            <Icon size={20} className={content.iconClass} />
            {content.headline}
          </h2>
          <p className="mt-1 text-[14px] text-[var(--text-muted)]">{content.subline}</p>
          {anchor && (
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              Counted from{" "}
              {anchor.source === "surgery"
                ? "the date of surgery"
                : "the patient added date (surgery date is not filled yet)"}
              : {formatDay(anchor.date)}.
            </p>
          )}
        </div>
        {anchor && selectedDate && (
          <div className="rounded border border-border bg-bg px-3 py-2 text-right">
            <p className="text-[11px] uppercase tracking-wide text-muted">Editing</p>
            <p className="font-mono text-[15px] font-semibold">Day {day}</p>
            <p className="text-[12px] text-muted">{formatDay(selectedDate)}</p>
          </div>
        )}
      </div>

      {anchor && (
        <>
          <div className="relative mt-4 h-2 overflow-hidden rounded bg-[var(--border)]">
            <div
              className={`h-2 rounded transition-[width] ${inPhoneWindow ? "bg-success" : "bg-accent"}`}
              style={{ width: `${progressPercent}%` }}
            />
            <span
              className="absolute -top-0.5 h-3 w-px bg-[var(--text)]/40"
              style={{ left: `${(FOLLOWUP_TOTAL_DAYS / FOLLOWUP_WINDOW_DAYS) * 100}%` }}
              aria-hidden="true"
            />
          </div>
          <div className="relative mt-1 h-4 text-[11px] text-muted">
            <span className="absolute left-0">Day 1</span>
            <span
              className="absolute -translate-x-1/2"
              style={{ left: `${(FOLLOWUP_TOTAL_DAYS / FOLLOWUP_WINDOW_DAYS) * 100}%` }}
            >
              Day 30
            </span>
            <span className="absolute right-0">Day 35</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous day"
                title="Previous day"
                disabled={day <= 1}
                onClick={() => onSelectDay(day - 1)}
                className="flex h-9 w-9 items-center justify-center rounded border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
              >
                <ChevronLeft size={16} />
              </button>
              <label className="flex items-center gap-2 text-[13px] text-muted">
                <span className="sr-only">Open follow-up day</span>
                <select
                  value={day}
                  onChange={(event) => onSelectDay(Number(event.target.value))}
                  className="min-h-[36px] rounded border border-border bg-bg px-2 font-mono text-[13px] text-[var(--text)]"
                >
                  {Array.from({ length: maxDay }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>
                      Day {value} · {formatDay(followupDayDate(anchor, value))}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                aria-label="Next day"
                title="Next day"
                disabled={day >= maxDay}
                onClick={() => onSelectDay(day + 1)}
                className="flex h-9 w-9 items-center justify-center rounded border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {currentDay !== null && currentDay >= 1 && currentDay <= maxDay && day !== currentDay && (
              <button
                type="button"
                onClick={() => onSelectDay(currentDay)}
                className="min-h-[36px] rounded border border-border px-2 text-[13px] text-muted hover:border-accent hover:text-accent"
              >
                Today (Day {currentDay})
              </button>
            )}
            {currentDay !== null && currentDay > FOLLOWUP_WINDOW_DAYS && day !== maxDay && (
              <button
                type="button"
                onClick={() => onSelectDay(maxDay)}
                className="min-h-[36px] rounded border border-border px-2 text-[13px] text-muted hover:border-accent hover:text-accent"
              >
                Latest day (Day {maxDay})
              </button>
            )}

            {day > 1 && (
              <button
                type="button"
                onClick={handleCopy}
                disabled={!canCopyPrevious}
                title={
                  canCopyPrevious
                    ? `Copy every value from Day ${day - 1} into Day ${day}`
                    : `Day ${day - 1} has no saved data to copy`
                }
                className="ml-auto flex min-h-[36px] items-center gap-1.5 rounded border border-accent px-3 text-[13px] font-medium text-accent hover:bg-focus-tint disabled:border-border disabled:text-muted disabled:opacity-50"
              >
                <Copy size={15} /> Nothing changed — copy Day {day - 1}
              </button>
            )}
          </div>

          {confirming && (
            <div
              role="alert"
              className="mt-2 flex flex-wrap items-center gap-2 rounded border border-error/40 bg-bg p-2 text-[13px]"
            >
              <TriangleAlert size={15} className="text-error" />
              <span>
                Day {day} already has data. Copy Day {day - 1} over it?
              </span>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  onCopyPrevious();
                }}
                className="min-h-[32px] rounded border border-error px-2 text-error hover:bg-error/10"
              >
                Copy anyway
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="min-h-[32px] rounded border border-border px-2 text-muted hover:border-accent"
              >
                Cancel
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

interface CardContent {
  headline: string;
  subline: string;
  icon: typeof CalendarDays;
  iconClass: string;
  borderClass: string;
}

function cardContent(
  phase: FollowupPhase,
  anchor: FollowupAnchor | null,
  currentDay: number | null,
  dueDate: Date | null,
  closeDate: Date | null,
): CardContent {
  if (!anchor || currentDay === null) {
    return {
      headline: "Follow-up date not set",
      subline:
        "Add the date of surgery in Section 6 to start the day count. Until then, this form still saves the 30-day values.",
      icon: TriangleAlert,
      iconClass: "text-error",
      borderClass: "border-error/50",
    };
  }

  if (phase === "before") {
    return {
      headline: `Follow-up starts ${formatDay(anchor.date)}`,
      subline: `Day 1 is ${formatDay(anchor.date)}. The first form will open on that day.`,
      icon: CalendarDays,
      iconClass: "text-muted",
      borderClass: "border-border",
    };
  }

  if (phase === "countdown") {
    const remaining = FOLLOWUP_TOTAL_DAYS - currentDay!;
    return {
      headline: `Day ${currentDay} of ${FOLLOWUP_TOTAL_DAYS}`,
      subline: `30-day follow-up due ${formatDay(dueDate!)} — ${remaining} day${
        remaining === 1 ? "" : "s"
      } to go. Phone window runs to ${formatDay(closeDate!)}.`,
      icon: CalendarDays,
      iconClass: "text-accent",
      borderClass: "border-accent/60",
    };
  }

  if (phase === "due") {
    return {
      headline: `Day ${FOLLOWUP_TOTAL_DAYS} of ${FOLLOWUP_TOTAL_DAYS} — due today`,
      subline: `Today is the 30-day follow-up. The extra phone-call window closes ${formatDay(
        closeDate!,
      )}.`,
      icon: PhoneCall,
      iconClass: "text-accent",
      borderClass: "border-accent",
    };
  }

  if (phase === "phone") {
    const extra = currentDay! - FOLLOWUP_TOTAL_DAYS;
    return {
      headline: `Phone follow-up · extra day ${extra} of ${FOLLOWUP_WINDOW_DAYS - FOLLOWUP_TOTAL_DAYS}`,
      subline: `The 5-day phone window closes ${formatDay(closeDate!)}. Keep copying the previous day when nothing changed.`,
      icon: PhoneCall,
      iconClass: "text-success",
      borderClass: "border-success/60",
    };
  }

  return {
    headline: "Follow-up window closed",
    subline: `The 35-day follow-up window closed on ${formatDay(
      closeDate!,
    )}. Past daily entries remain available below for review.`,
    icon: CheckCircle2,
    iconClass: "text-success",
    borderClass: "border-border",
  };
}
