"use client";

// Three-state sync indicator: Online and synced / Offline (n changes waiting)
// / Syncing. Success green only here and for completed sections.

import { useEffect, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/dexie";

type SyncState = "synced" | "offline" | "syncing" | "waiting";

export function SyncStatus() {
  const pending = useLiveQuery(
    () => (db.isOpen() ? db.syncQueue.where("state").equals("queued").count() : Promise.resolve(0)),
    [],
  );
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    const onFlush = (event: Event) => setSyncing(Boolean((event as CustomEvent).detail?.active));
    window.addEventListener("rhd-sync-state", onFlush);
    return () => window.removeEventListener("rhd-sync-state", onFlush);
  }, []);

  const count = pending ?? 0;
  const state: SyncState = !online ? "offline" : syncing ? "syncing" : count > 0 ? "waiting" : "synced";

  if (state === "offline") {
    return (
      <span className="flex items-center gap-1.5 border border-border rounded px-2 py-1 text-muted">
        <CloudOff size={14} />
        Offline{count > 0 ? `, ${count} change${count === 1 ? "" : "s"} waiting` : ""}
      </span>
    );
  }
  if (state === "syncing") {
    return (
      <span className="flex items-center gap-1.5 border border-border rounded px-2 py-1 text-accent">
        <RefreshCw size={14} />
        Syncing
      </span>
    );
  }
  if (state === "waiting") {
    return (
      <span className="flex items-center gap-1.5 border border-border rounded px-2 py-1 text-muted">
        <Cloud size={14} />
        {count} change{count === 1 ? "" : "s"} waiting to sync
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 border border-border rounded px-2 py-1 text-success">
      <Cloud size={14} />
      Online and synced
    </span>
  );
}