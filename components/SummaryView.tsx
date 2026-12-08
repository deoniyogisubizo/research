"use client";

// Summary after Section 9: sections completed, fields still empty, and the
// Finish record button. Finishing is allowed at any time.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SectionRail } from "./SectionRail";
import { SECTIONS } from "@/config/fields";
import { COMPLETION_SECTIONS } from "@/config/types";
import { computeSectionStatuses, missingSectionFields } from "@/lib/sections";
import { questionsForSection, type CustomQuestion } from "@/lib/custom-questions";
import type { PatientView } from "@/lib/server/patients";

function findFieldQ(sectionId: string, fieldLabel: string): number | null {
  const section = SECTIONS.find((s) => s.id === sectionId);
  if (!section) return null;
  const field = section.fields.find((f) => f.label === fieldLabel);
  return field?.q ?? null;
}

export function SummaryView({
  patient,
  customQuestions,
}: {
  patient: PatientView;
  customQuestions: CustomQuestion[];
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const statuses = computeSectionStatuses(patient.data, customQuestions);
  // Only questions owned by the "Additional questions" section count here.
  const additionalQuestions = questionsForSection(customQuestions, "custom");
  const completeCount = COMPLETION_SECTIONS.filter((id) => statuses[id] === "complete").length;

  const missing = SECTIONS.map((section) => ({
    section: section.num ? `S${section.num}. ${section.title}` : section.title,
    id: section.id,
    fields: missingSectionFields(section.id, patient.data, customQuestions),
  })).filter((entry) => entry.fields.length > 0);

  return (
    // Same page margin as every other screen in the app (max-w-6xl + padding).
    <div className="mx-auto w-full max-w-6xl px-4 py-4">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-16">
        <SectionRail
          patientId={patient.clientId}
          activeSection="summary"
          statuses={statuses}
          hiddenSections={additionalQuestions.length === 0 ? ["custom"] : []}
        />
        <div className="min-w-0 flex-1">
          <div className="mb-3 border-b border-border pb-2">
            <h1 className="text-lg font-semibold">Record summary</h1>
            <p className="text-muted">
              MRN {patient.mrn} · {completeCount}/9 sections complete
            </p>
          </div>
          <div className="mx-auto w-full max-w-[660px] lg:pl-6">
          <div className="rounded-card border border-border bg-surface p-3">
            {missing.length === 0 ? (
              <p className="text-success">All fields are filled. The record is ready to finish.</p>
            ) : (
              <>
                <p className="text-muted">
                  Fields still empty (you can finish now and fill them later):
                </p>
                <ul className="mt-2 space-y-1">
                  {missing.map((entry) => (
                    <li key={entry.section}>
                      <button
                        type="button"
                        className="text-left"
                        onClick={() => router.push(`/patients/${patient.clientId}/${entry.id}`)}
                      >
                        <span className="font-medium hover:text-accent">{entry.section}: </span>
                        <span className="text-muted">
                          {entry.fields.map((fieldLabel) => {
                            const q = findFieldQ(entry.id, fieldLabel);
                            return q !== null ? `${q}. ${fieldLabel}` : fieldLabel;
                          }).join(", ")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={state === "saving" || state === "done"}
                onClick={async () => {
                  setState("saving");
                  const response = await fetch(`/api/patients/${patient.clientId}/finish`, { method: "POST" });
                  if (response.ok) {
                    setState("done");
                    setMessage("Record finished.");
                    setTimeout(() => router.push("/"), 800);
                  } else {
                    const body = await response.json().catch(() => ({}));
                    setState("error");
                    setMessage(body.error ?? "Could not finish the record.");
                  }
                }}
                className="min-h-[44px] rounded bg-accent px-4 text-bg"
              >
                {state === "saving" ? "Finishing..." : "Finish record"}
              </button>
              {message && (
                <span className={state === "error" ? "text-error" : "text-success"}>{message}</span>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
