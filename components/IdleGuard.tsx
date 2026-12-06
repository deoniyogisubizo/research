"use client";

// Signs the clerk out after 30 minutes of inactivity while online. Drafts stay
// safe in IndexedDB; only an explicit logout clears them, and only once the
// sync queue is empty.

import { useEffect, type ReactNode } from "react";
import { signOut } from "next-auth/react";
import { getPendingCount } from "@/lib/offline/sync-engine";

const IDLE_MS = 30 * 60 * 1000;

export function IdleGuard({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer: number | undefined;
    const reset = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (!navigator.onLine) return; // offline: keep the session, sync later
        const pending = await getPendingCount();
        if (pending > 0) return; // unsynced work: stay signed in
        await signOut({ callbackUrl: "/login" });
      }, IDLE_MS);
    };
    const events: (keyof WindowEventMap)[] = ["mousedown", "keydown", "touchstart", "scroll"];
    events.forEach((event) => window.addEventListener(event, reset));
    reset();
    return () => {
      events.forEach((event) => window.removeEventListener(event, reset));
      if (timer) window.clearTimeout(timer);
    };
  }, []);
  return <>{children}</>;
}