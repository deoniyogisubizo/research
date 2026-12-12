// Passcode unlock: no username. White full-screen, one centred card with sharp
// edges. The passcode auto-submits the moment all digits are entered.

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { KeyRound, Loader2 } from "lucide-react";
import { MIN_PASSCODE_LENGTH } from "@/lib/constants";
import { isValidPasscode, toPasscodeDigits } from "@/lib/passcode";
import { cacheUserProfile } from "@/lib/offline/sync-engine";
import { db } from "@/lib/dexie";

const MAX_OFFLINE_SESSION_MS = 72 * 60 * 60 * 1000;
const DEVICE_LOCK_KEY = "rhd-passcode-lock";
const DEVICE_LOCK_MS = 15 * 60 * 1000;
const MAX_TRIES = 5;

function LoginForm() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Where to go once the passcode is accepted. Route protection (middleware and
  // the per-page guards) sends the user here with `?callbackUrl=<path>` so the
  // recent page is restored after unlocking; `?from=` is kept as a legacy
  // alias. Only relative paths are accepted so /login cannot be used as an
  // open redirect onto another origin.
  const returnTo = useMemo(() => {
    if (typeof window === "undefined") return "/";
    const params = new URLSearchParams(window.location.search);
    // `callbackUrl` is what the route protection sends; `from` is a legacy alias.
    const next = (params.get("callbackUrl") ?? params.get("from"))?.trim();
    if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
    return next;
  }, []);

  useEffect(() => {
    // Already unlocked (revisit or expired session refreshed in another tab):
    // go back to the page the clerk came from instead of always the dashboard.
    if (status === "authenticated" && returnTo !== window.location.pathname) {
      router.replace(returnTo);
    }
  }, [status, router, returnTo]);

  useEffect(() => {
    inputRef.current?.focus();
    try {
      const stored = Number(localStorage.getItem(DEVICE_LOCK_KEY) ?? 0);
      if (stored > Date.now()) setLockedUntil(stored);
    } catch {
      // storage unavailable: no device lock
    }
  }, []);

  const registerFailure = () => {
    try {
      const attempts = Number(localStorage.getItem("rhd-passcode-tries") ?? 0) + 1;
      localStorage.setItem("rhd-passcode-tries", String(attempts));
      if (attempts >= MAX_TRIES) {
        const until = Date.now() + DEVICE_LOCK_MS;
        localStorage.setItem(DEVICE_LOCK_KEY, String(until));
        setLockedUntil(until);
      }
    } catch {
      // storage unavailable
    }
  };

  const clearFailures = () => {
    try {
      localStorage.removeItem("rhd-passcode-tries");
      localStorage.removeItem(DEVICE_LOCK_KEY);
    } catch {
      // ignore
    }
    setLockedUntil(null);
  };

  const attempt = async (code: string, retried = false) => {
    // `retried` re-enters while busy, so only honour the busy guard on the
    // first pass.
    if (lockedUntil || (busy && !retried)) return;
    if (!isValidPasscode(code)) {
      setError(`Passcode must be at least ${MIN_PASSCODE_LENGTH} digits.`);
      setPasscode("");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    let unreachable = false;
    let wrongPasscode = false;
    try {
      const result = await signIn("credentials", { passcode: code, redirect: false });
      if (result?.error === "DatabaseUnavailable") unreachable = true;
      else if (result?.error) wrongPasscode = true;
    } catch {
      // signIn itself failed (offline, DNS, aborted request): same class as an
      // unreachable database.
      unreachable = true;
    }
    if (unreachable) {
      // The server or the database was not reachable — that is not a passcode
      // problem and must never trigger the device lock. Retry once, then say so
      // plainly so the clerk knows to check the connection instead of retyping.
      if (!retried) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        return attempt(code, true);
      }
      setBusy(false);
      setPasscode("");
      setError("Cannot reach the server right now. Check your connection and try again.");
      inputRef.current?.focus();
      return;
    }
    if (wrongPasscode) {
      setBusy(false);
      setPasscode("");
      registerFailure();
      setError("Incorrect passcode. Please try again.");
      inputRef.current?.focus();
      return;
    }
    clearFailures();
    // Cache the profile so the clerk can keep working offline for up to 72 h.
    // Never let a hiccup here block the redirect.
    const response = await fetch("/api/session-profile").catch(() => null);
    if (response?.ok) {
      const profile = await response.json();
      if (profile?.username) {
        await cacheUserProfile({ ...profile, cachedAt: Date.now() });
        const cached = await db.meta.get("user");
        if (cached && Date.now() - (cached.value as { cachedAt: number }).cachedAt > MAX_OFFLINE_SESSION_MS) {
          await db.meta.delete("user");
        }
      }
    }
    setBusy(false);
    // Return to the page the clerk was on before the passcode screen.
    router.replace(returnTo);
  };

  const onChange = (value: string) => {
    const digits = toPasscodeDigits(value);
    setPasscode(digits);
    setError("");
    // Auto-unlock: as soon as the inserted digits form a valid passcode, submit
    // without waiting for the Unlock button.
    if (digits && isValidPasscode(digits) && !busy && !lockedUntil) {
      void attempt(digits);
    }
  };

  const remaining = lockedUntil ? Math.ceil((lockedUntil - Date.now()) / 60000) : 0;

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-[400px] rounded-none border border-[#CBD5E1] bg-white p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-none border border-[#CBD5E1]">
            <KeyRound size={18} className="text-[#0284C7]" />
          </span>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#64748B]">
            RHD Surgery Data Entry
          </p>
        </div>

        <h1 className="mt-6 text-[22px] font-semibold text-[#1E293B]">Welcome back, doctor</h1>
        <p className="mt-1 text-[#64748B]">Enter your passcode to continue.</p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void attempt(passcode);
          }}
          className="mt-6"
        >
          <label htmlFor="passcode" className="mb-2 block text-[13px] font-medium text-[#1E293B]">
            Passcode
          </label>
          <input
            ref={inputRef}
            id="passcode"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            disabled={Boolean(lockedUntil) || busy}
            value={passcode}
            onChange={(event) => onChange(event.target.value)}
            minLength={MIN_PASSCODE_LENGTH}
            required
            aria-describedby="passcode-hint"
            className={`w-full rounded-[5px] border bg-white px-4 py-3 text-center font-mono text-[20px] tracking-[0.55em] text-[#1E293B] placeholder:tracking-[0.55em] placeholder:text-[#CBD5E1] focus:outline-none ${
              error ? "border-[#EF4444]" : "border-[#CBD5E1] focus:border-[#0284C7]"
            }`}
          />
          <div id="passcode-hint" className="mt-2 min-h-[20px] text-[13px]">
            {lockedUntil ? (
              <p className="text-[#EF4444]">
                Too many attempts. Try again in {remaining} minute{remaining === 1 ? "" : "s"}.
              </p>
            ) : error ? (
              <p className="text-[#EF4444]">{error}</p>
            ) : busy ? (
              <p className="text-[#64748B]">Checking passcode...</p>
            ) : (
              <p className="text-[#94A3B8]">
                {passcode.length < MIN_PASSCODE_LENGTH
                  ? `At least ${MIN_PASSCODE_LENGTH} digits`
                  : `${passcode.length} digits entered`}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={Boolean(lockedUntil) || busy}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-none bg-[#0284C7] px-4 font-medium text-white hover:bg-[#0369A1] disabled:opacity-60"
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            {busy ? "Checking..." : "Unlock"}
          </button>
        </form>

        <p className="mt-6 border-t border-[#F1F5F9] pt-4 text-[12px] text-[#94A3B8]">
          Preoperative Pulmonary Hypertension and Early Outcomes After RHD Surgery in Rwanda · King
          Faisal Hospital
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <LoginForm />;
}