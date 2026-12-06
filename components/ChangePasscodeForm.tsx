"use client";

// Self-service passcode change card. Fields are stacked one per row so the
// current, new and confirmation values are easy to check on desktop and mobile.

import { useId, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { MIN_PASSCODE_LENGTH } from "@/lib/constants";
import { passcodeChangeError, toPasscodeDigits } from "@/lib/passcode";

type PasscodeField = "current" | "next" | "confirm";

const FIELDS: { key: PasscodeField; label: string; hint: string }[] = [
  {
    key: "current",
    label: "Current passcode",
    hint: "The passcode you use to sign in now.",
  },
  {
    key: "next",
    label: "New passcode",
    hint: `Use at least ${MIN_PASSCODE_LENGTH} digits. There is no maximum length.`,
  },
  {
    key: "confirm",
    label: "Confirm new passcode",
    hint: "Re-enter the new passcode exactly as you typed it.",
  },
];

export function ChangePasscodeForm() {
  const idPrefix = useId();
  const [passcodes, setPasscodes] = useState<Record<PasscodeField, string>>({
    current: "",
    next: "",
    confirm: "",
  });
  const [visible, setVisible] = useState<Record<PasscodeField, boolean>>({
    current: false,
    next: false,
    confirm: false,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fieldId = (key: PasscodeField) => `${idPrefix}-${key}`;
  const hintId = (key: PasscodeField) => `${idPrefix}-${key}-hint`;

  const setField = (key: PasscodeField, value: string) => {
    setPasscodes((prev) => ({ ...prev, [key]: toPasscodeDigits(value) }));
  };

  const toggleVisible = (key: PasscodeField) => {
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    const changeError = passcodeChangeError(passcodes);
    if (changeError) {
      setError(changeError);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPasscode: passcodes.current,
          newPasscode: passcodes.next,
          confirmPasscode: passcodes.confirm,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(body.error ?? "Could not update the passcode.");
        return;
      }
      setPasscodes({ current: "", next: "", confirm: "" });
      setVisible({ current: false, next: false, confirm: false });
      setMessage("Passcode updated. Use the new passcode the next time you sign in.");
    } catch {
      setError("Could not update the passcode. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface shadow-sm">
      <div className="flex items-start gap-3 border-b border-border bg-bg px-4 py-4 sm:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-accent">
          <KeyRound size={18} />
        </span>
        <div>
          <h2 className="text-base font-semibold">Change passcode</h2>
          <p className="mt-0.5 text-muted">
            Confirm your current passcode before choosing a new one.
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="px-4 py-4 sm:px-5 sm:py-5">
        <div className="space-y-4">
          {FIELDS.map((field) => (
            <div key={field.key}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor={fieldId(field.key)} className="font-medium">
                  {field.label}
                </label>
                <span className="text-xs text-muted">{MIN_PASSCODE_LENGTH}+ digits</span>
              </div>
              <div className="relative">
                <input
                  id={fieldId(field.key)}
                  type={visible[field.key] ? "text" : "password"}
                  inputMode="numeric"
                  autoComplete="off"
                  pattern={`[0-9]{${MIN_PASSCODE_LENGTH},}`}
                  value={passcodes[field.key]}
                  onChange={(event) => setField(field.key, event.target.value)}
                  required
                  aria-describedby={hintId(field.key)}
                  className="h-11 w-full rounded border border-border bg-bg px-3 pr-12 font-mono tracking-[0.25em]"
                />
                <button
                  type="button"
                  onClick={() => toggleVisible(field.key)}
                  aria-label={`${visible[field.key] ? "Hide" : "Show"} ${field.label.toLowerCase()}`}
                  aria-pressed={visible[field.key]}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-accent"
                >
                  {visible[field.key] ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p id={hintId(field.key)} className="mt-1 text-xs text-muted">
                {field.hint}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-5 border-t border-border pt-4">
          {message && (
            <p
              role="status"
              className="mb-3 flex items-start gap-2 rounded border border-success bg-bg px-3 py-2 text-success"
            >
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              <span>{message}</span>
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="mb-3 flex items-start gap-2 rounded border border-error bg-bg px-3 py-2 text-error"
            >
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-xs text-muted">
              <ShieldCheck size={14} className="mt-0.5 shrink-0" />
              Your current passcode is required to make this change.
            </p>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded bg-accent px-4 font-medium text-bg disabled:opacity-60 sm:w-auto"
            >
              {busy && <Loader2 size={16} className="animate-spin" />}
              {busy ? "Updating passcode..." : "Update passcode"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
