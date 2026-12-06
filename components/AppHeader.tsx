"use client";

// App header: study title, sync state, theme toggle, navigation, logout.

import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { Moon, Sun, LogOut } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { clearCachedUser } from "@/lib/offline/sync-engine";
import { db } from "@/lib/dexie";

export function AppHeader() {
  const { data: session } = useSession();
  const { resolved, setTheme } = useTheme();
  const role = session?.user?.role;

  return (
    <header>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          RHD Surgery Data Entry
        </Link>
        <span className="hidden text-muted sm:inline">King Faisal Hospital</span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
            aria-label={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="flex min-h-[44px] items-center gap-1 rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
          >
            {resolved === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            {resolved === "dark" ? "Light" : "Dark"}
          </button>
          {(role === "admin" || role === "viewer") && (
            <Link
              href="/reports"
              className="flex min-h-[44px] items-center rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
            >
              Reports
            </Link>
          )}
          {role === "admin" && (
            <Link
              href="/admin/users"
              className="flex min-h-[44px] items-center rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
            >
              Users
            </Link>
          )}
          <Link
            href="/settings"
            className="flex min-h-[44px] items-center rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
          >
            Settings
          </Link>
          <button
            type="button"
            onClick={async () => {
              const pending = await db.syncQueue.where("state").equals("queued").count();
              if (pending > 0) {
                const confirmed = window.confirm(
                  `${pending} change${pending === 1 ? "" : "s"} have not synced yet. Log out anyway? Your drafts stay on this device.`,
                );
                if (!confirmed) return;
              }
              await clearCachedUser();
              await signOut({ callbackUrl: "/login" });
            }}
            className="flex min-h-[44px] items-center gap-1 rounded border border-border px-3 text-muted hover:border-accent hover:text-accent"
          >
            <LogOut size={16} /> Log out
          </button>
        </div>
      </div>
    </header>
  );
}