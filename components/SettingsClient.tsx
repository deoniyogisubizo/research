"use client";

// Settings: appearance, local data, and (for admins) the custom-question
// builder used by the "Additional questions" section of every record.

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useTheme } from "./ThemeProvider";
import { clearLocalData } from "@/lib/offline/sync-engine";
import { db } from "@/lib/dexie";
import type { CustomQuestion } from "@/lib/custom-questions";
import type { Role } from "@/models/User";
import { ChangePasscodeForm } from "./ChangePasscodeForm";
import { FormBuilder } from "./FormBuilder";

const THEMES = [
  { value: "system", label: "Follow system" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

interface SettingsAccount {
  username: string;
  fullName: string;
  role: Role;
}

interface SettingsClientProps {
  account: SettingsAccount;
  initialQuestions: CustomQuestion[];
}

export function SettingsClient({ account, initialQuestions }: SettingsClientProps) {
  const { theme, setTheme } = useTheme();
  const { update: updateSession } = useSession();
  const [tab, setTab] = useState<"general" | "form">("general");
  const [pending, setPending] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [profileName, setProfileName] = useState(account.fullName);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const isAdmin = account.role === "admin";

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileMessage("");
    setProfileError("");
    const fullName = profileName.trim();
    if (fullName.length < 2) {
      setProfileError("Enter your full name.");
      return;
    }
    setProfileBusy(true);
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setProfileError(body.error ?? "Could not update your name.");
        return;
      }
      const savedName = body.fullName ?? fullName;
      setProfileName(savedName);
      setProfileMessage("Name updated.");
      void updateSession({ name: savedName });
    } catch {
      setProfileError("Could not update your name. Check your connection and try again.");
    } finally {
      setProfileBusy(false);
    }
  };

  const countPending = async () => {
    const count = db.isOpen()
      ? await db.syncQueue.where("state").equals("queued").count()
      : 0;
    setPending(count);
    return count;
  };

  return (
    <main className="mx-auto max-w-6xl px-3 py-4">
      <h1 className="text-lg font-semibold">Settings</h1>

      <div role="tablist" aria-label="Settings sections" className="mt-3 flex flex-wrap gap-1 border-b border-border pb-2">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "general"}
          onClick={() => setTab("general")}
          className={`min-h-[44px] rounded border px-3 ${
            tab === "general" ? "option-active font-medium" : "border-border hover:border-accent"
          }`}
        >
          General
        </button>
        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "form"}
            onClick={() => setTab("form")}
            className={`min-h-[44px] rounded border px-3 ${
              tab === "form" ? "option-active font-medium" : "border-border hover:border-accent"
            }`}
          >
            Form settings / Manage questions
          </button>
        )}
      </div>

      {tab === "general" && (
        <div className="mt-3 max-w-2xl space-y-3">
          <section className="rounded-card border border-border bg-surface p-3">
            <h2 className="font-medium">My account</h2>
            <dl className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-muted">Username</dt>
                <dd className="font-mono">{account.username}</dd>
              </div>
              <div>
                <dt className="text-muted">Role</dt>
                <dd className="capitalize">{account.role}</dd>
              </div>
            </dl>
            <form onSubmit={saveProfile} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="block flex-1">
                <span className="mb-1 block text-muted">Full name</span>
                <input
                  value={profileName}
                  onChange={(event) => setProfileName(event.target.value)}
                  minLength={2}
                  maxLength={120}
                  required
                  className="w-full rounded border border-border bg-bg px-2 py-2"
                />
              </label>
              <button
                type="submit"
                disabled={profileBusy}
                className="min-h-[44px] rounded bg-accent px-4 font-medium text-bg disabled:opacity-60"
              >
                {profileBusy ? "Saving..." : "Save name"}
              </button>
            </form>
            {profileMessage && (
              <p role="status" className="mt-2 text-success">
                {profileMessage}
              </p>
            )}
            {profileError && (
              <p role="alert" className="mt-2 text-error">
                {profileError}
              </p>
            )}
          </section>

          <ChangePasscodeForm />

          <section className="rounded-card border border-border bg-surface p-3">
            <h2 className="font-medium">Appearance</h2>
            <div className="mt-2 flex flex-wrap gap-1">
              {THEMES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setTheme(option.value)}
                  className={`min-h-[44px] rounded border px-3 ${
                    theme === option.value ? "option-active font-medium" : "border-border hover:border-accent"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-3">
            <h2 className="font-medium">Local data</h2>
            <p className="mt-1 text-muted">
              Records cached on this device (IndexedDB) let you keep working offline. Clearing them only
              removes the local copy; the server keeps every record.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setError("");
                  setMessage("");
                  const count = await countPending();
                  if (count > 0) {
                    setError(
                      `${count} change${count === 1 ? "" : "s"} are waiting to sync. Go online and wait for the sync to finish before clearing.`,
                    );
                    return;
                  }
                  const result = await clearLocalData();
                  if (result.ok) setMessage("Local data cleared. Sign in again to keep working.");
                  else setError(result.reason ?? "Could not clear local data.");
                }}
                className="min-h-[44px] rounded border border-error px-3 text-error hover:bg-error/10"
              >
                Clear local data
              </button>
              {message && <span className="text-success">{message}</span>}
              {error && <span className="text-error">{error}</span>}
            </div>
          </section>
        </div>
      )}

      {isAdmin && (
        <div className={tab === "form" ? "mt-4" : "hidden"}>
          <FormBuilder initialQuestions={initialQuestions} />
        </div>
      )}
    </main>
  );
}
