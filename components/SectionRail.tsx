"use client";

// Left rail: the 9 sections plus identification and the summary, each with its
// state (not started, in progress, complete).

import Link from "next/link";
import { Check, Circle, Loader2 } from "lucide-react";
import { SECTIONS } from "@/config/fields";
import type { SectionStatus } from "@/lib/sections";

interface SectionRailProps {
  patientId: string;
  activeSection: string;
  statuses: Record<string, SectionStatus | string>;
  /** Sections to leave out of the rail, e.g. no custom questions yet. */
  hiddenSections?: string[];
  onNavigate?: (sectionId: string) => void;
}

const ICONS: Record<string, typeof Circle> = {
  complete: Check,
  in_progress: Loader2,
  not_started: Circle,
};

export function SectionRail({ patientId, activeSection, statuses, hiddenSections = [] }: SectionRailProps) {
  return (
    <nav
      aria-label="Record sections"
      className="w-full px-2 lg:sticky lg:top-4 lg:w-[272px] lg:shrink-0 lg:self-start lg:px-0"
    >
      <ul className="space-y-0.5">
        {SECTIONS.filter((section) => !hiddenSections.includes(section.id)).map((section) => {
          const status = statuses[section.id] ?? "not_started";
          const active = activeSection === section.id;
          const Icon = ICONS[status] ?? Circle;
          const label = section.num ? `S${section.num}. ${section.title}` : section.title;
          return (
            <li key={section.id}>
              <Link
                href={`/patients/${patientId}/${section.id}`}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[44px] items-center gap-2 rounded border px-2 py-2 ${
                  active
                    ? "option-active font-medium"
                    : "border-transparent hover:border-border hover:bg-surface"
                }`}
              >
                <Icon
                  size={14}
                  className={
                    status === "complete"
                      ? "shrink-0 text-success"
                      : status === "in_progress"
                        ? "shrink-0 text-accent"
                        : "shrink-0 text-muted"
                  }
                />
                <span className="truncate">{label}</span>
              </Link>
            </li>
          );
        })}
        <li className="pt-2">
          <Link
            href={`/patients/${patientId}/summary`}
            className={`flex min-h-[44px] items-center gap-2 rounded border px-2 py-2 ${
              activeSection === "summary"
                ? "option-active font-medium"
                : "border-transparent hover:border-border hover:bg-surface"
            }`}
          >
            <span className="w-3.5 shrink-0 text-center text-muted">Σ</span>
            <span className="truncate">Summary and finish</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}