"use client";

// Conflict dialog: both users changed the same field. The clerk picks which
// value to keep. Nothing is silently lost.

import { useState } from "react";
import type { ConflictInfo } from "@/lib/dexie";
import { RadioIcon } from "./RadioIcon";

interface ConflictDialogProps {
  conflict: ConflictInfo;
  onResolve: (choices: Record<string, "local" | "server">) => void;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "(empty)";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "(empty)";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function ConflictDialog({ conflict, onResolve }: ConflictDialogProps) {
  const [choices, setChoices] = useState<Record<string, "local" | "server">>({});

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Resolve conflicting changes"
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4"
    >
      <div className="w-full max-w-lg rounded-card border border-border bg-surface p-4">
        <h2 className="text-base font-semibold">Conflicting changes</h2>
        <p className="mt-1 text-muted">
          This section was edited on this device and by someone else. Choose the value to keep for each
          field.
        </p>
        <div className="mt-3 space-y-3">
          {conflict.conflicts.map((field) => (
            <div key={field.key} className="rounded border border-border p-2">
              <p className="font-medium">{field.key}</p>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                {(["local", "server"] as const).map((side) => (
                  <label
                    key={side}
                    className={`relative flex min-h-[44px] cursor-pointer items-start gap-3 rounded border px-3 py-2 transition-colors ${
                      (choices[field.key] ?? "server") === side
                        ? "border-[var(--accent)] bg-[var(--focus-tint)] font-medium"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${conflict.operationId}-${field.key}`}
                      checked={(choices[field.key] ?? "server") === side}
                      onChange={() => setChoices((prev) => ({ ...prev, [field.key]: side }))}
                      className="peer sr-only"
                    />
                    <RadioIcon checked={(choices[field.key] ?? "server") === side} />
                    <span className="mt-0.5 flex flex-col">
                      <span className="text-[var(--text-muted)]">{side === "local" ? "This device" : "Server"}</span>
                      <span className="font-mono">{formatValue(side === "local" ? field.localValue : field.serverValue)}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() =>
              onResolve(
                Object.fromEntries(conflict.conflicts.map((field) => [field.key, "server" as const])),
              )
            }
            className="min-h-[44px] rounded border border-border px-3 hover:border-accent"
          >
            Keep all server values
          </button>
          <button
            type="button"
            onClick={() =>
              onResolve(
                Object.fromEntries(
                  conflict.conflicts.map((field) => [
                    field.key,
                    (choices[field.key] ?? "server") as "local" | "server",
                  ]),
                ),
              )
            }
            className="min-h-[44px] rounded bg-accent px-3 text-bg"
          >
            Apply choices
          </button>
        </div>
      </div>
    </div>
  );
}