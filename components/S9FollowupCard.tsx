"use client";

// Compact timeline card for the 30-day follow-up section. It shows the current
// day, a thin progress bar, and the controls to open a past day or copy the
// previous day when nothing changed.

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
  /** Today's post-op day (may be < 0 or > 35). */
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

  const summary = cardSummary(phase, currentDay, anchor?.date ?? null, closeDate);
  const Icon = summary.icon;

  const handleCopy = () => {
    if (hasCurrentData) setConfirming(true);
    else onCopyPrevious();
  };

  return (
    <section
      className={`mb-3 rounded-card border bg-surface px-3 py-2.5 shadow-sm ${summary.borderClass}`}
      aria-label="30-day follow-up timeline"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        <h2
          className="flex items-center gap-1.5 text-[18px] font-semibold text-[var(--text)]"
          aria-live="polite"
        >
          <Icon size={16} className={summary.iconClass} />
          {summary.headline}
          {summary.note && (
            <span className="text-[14px] font-normal text-muted">· {summary.note}</span>
          )}
        </h2>
        {anchor && selectedDate && (
          <p className="text-[14px] text-muted">
            Day {day} · {formatDay(selectedDate)}
          </p>
        )}
      </div>

      {anchor && (
        <>
          <div className="relative mt-2 h-1.5 overflow-hidden rounded bg-[var(--border)]">
            <div
              className={`h-1.5 rounded transition-[width] ${
                inPhoneWindow ? "bg-success" : "bg-accent"
              }`}
              style={{ width: `${progressPercent}%` }}
            />
            <span
              className="absolute -top-0.5 h-2.5 w-px bg-[var(--text)]/40"
              style={{ left: `${(FOLLOWUP_TOTAL_DAYS / FOLLOWUP_WINDOW_DAYS) * 100}%` }}
              aria-hidden="true"
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous day"
                title="Previous day"
                disabled={day <= 0}
                onClick={() => onSelectDay(day - 1)}
                className="flex h-8 w-8 items-center justify-center rounded border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
              >
                <ChevronLeft size={15} />
              </button>
              <label>
                <span className="sr-only">Open follow-up day</span>
                <select
                  value={day}
                  onChange={(event) => onSelectDay(Number(event.target.value))}
                  className="h-8 rounded border border-border bg-bg px-1.5 font-mono text-[14px] text-[var(--text)]"
                >
                  {Array.from({ length: maxDay + 1 }, (_, value) => value).map((value) => (
                    <option key={value} value={value}>
                      {value === 0 ? "Day 0 · surgery" : `Day ${value}`}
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
                className="flex h-8 w-8 items-center justify-center rounded border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
              >
                <ChevronRight size={15} />
              </button>
              {currentDay !== null && currentDay >= 0 && currentDay <= maxDay && day !== currentDay && (
                <button
                  type="button"
                  onClick={() => onSelectDay(currentDay)}
                  className="h-8 rounded border border-border px-2 text-[14px] text-muted hover:border-accent hover:text-accent"
                >
                  Today
                </button>
              )}
            </div>

            {day > 0 && (
              <button
                type="button"
                onClick={handleCopy}
                disabled={!canCopyPrevious}
                title={
                  canCopyPrevious
                    ? `Copy Day ${day - 1} into Day ${day}`
                    : `Day ${day - 1} has no saved data`
                }
                className="flex h-8 items-center gap-1 rounded border border-accent px-2 text-[14px] font-medium text-accent hover:bg-focus-tint disabled:border-border disabled:text-muted disabled:opacity-50"
              >
                <Copy size={14} /> Nothing changed
              </button>
            )}
          </div>

          {confirming && (
            <div
              role="alert"
              className="mt-2 flex flex-wrap items-center gap-2 rounded border border-error/40 bg-bg px-2 py-1.5 text-[14px]"
            >
              <TriangleAlert size={14} className="text-error" />
              <span>Overwrite Day {day}?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  onCopyPrevious();
                }}
                className="h-7 rounded border border-error px-2 text-error hover:bg-error/10"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="h-7 rounded border border-border px-2 text-muted hover:border-accent"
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

interface CardSummary {
  headline: string;
  note: string;
  icon: typeof CalendarDays;
  iconClass: string;
  borderClass: string;
}

function cardSummary(
  phase: FollowupPhase,
  currentDay: number | null,
  anchorDate: Date | null,
  closeDate: Date | null,
): CardSummary {
  if (currentDay === null) {
    return {
      headline: "Follow-up date missing",
      note: "add surgery date",
      icon: TriangleAlert,
      iconClass: "text-error",
      borderClass: "border-error/50",
    };
  }

  if (phase === "before") {
    return {
      headline: "Not started",
      note: `starts ${formatDay(anchorDate)}`,
      icon: CalendarDays,
      iconClass: "text-muted",
      borderClass: "border-border",
    };
  }

  if (phase === "countdown") {
    const remaining = FOLLOWUP_TOTAL_DAYS - currentDay;
    return {
      headline: `Day ${currentDay} of ${FOLLOWUP_TOTAL_DAYS}`,
      note: `${remaining} day${remaining === 1 ? "" : "s"} left`,
      icon: CalendarDays,
      iconClass: "text-accent",
      borderClass: "border-accent/60",
    };
  }

  if (phase === "due") {
    return {
      headline: `Day ${FOLLOWUP_TOTAL_DAYS} of ${FOLLOWUP_TOTAL_DAYS}`,
      note: "due today",
      icon: PhoneCall,
      iconClass: "text-accent",
      borderClass: "border-accent",
    };
  }

  if (phase === "phone") {
    return {
      headline: `Day ${currentDay} of ${FOLLOWUP_WINDOW_DAYS}`,
      note: "phone follow-up",
      icon: PhoneCall,
      iconClass: "text-success",
      borderClass: "border-success/60",
    };
  }

  return {
    headline: "Follow-up closed",
    note: closeDate ? formatDay(closeDate) : "",
    icon: CheckCircle2,
    iconClass: "text-success",
    borderClass: "border-border",
  };
}
