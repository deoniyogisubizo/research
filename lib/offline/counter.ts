// Monotonic counter for client IDs. Persists in IndexedDB (client) or MongoDB (server)
// so the sequence survives restarts and never reuses numbers, even if records are deleted.

import { db } from "@/lib/dexie";
import { connectDB } from "@/lib/db";
import Counter, { nextSequence } from "@/models/Counter";

let serverCounterPromise: Promise<number> | null = null;

/** Get the next client ID (monotonic, never reused). Works on client and server. */
export async function nextClientId(): Promise<string> {
  if (typeof window !== "undefined") {
    // Client-side: use IndexedDB
    return db.transaction("rw", db.meta, async () => {
      const record = await db.meta.get("client-id-counter");
      const next = (record?.value as number ?? 0) + 1;
      await db.meta.put({ key: "client-id-counter", value: next });
      return `C${String(next).padStart(6, "0")}`;
    });
  }
  // Server-side: use MongoDB counter
  const next = await nextSequence("client-id-counter");
  return `C${String(next).padStart(6, "0")}`;
}

/** Peek at the current counter value without incrementing. */
export async function peekClientIdCounter(): Promise<number> {
  if (typeof window !== "undefined") {
    const record = await db.meta.get("client-id-counter");
    return record?.value as number ?? 0;
  }
  await connectDB();
  const counter = await Counter.findOne({ key: "client-id-counter" }).lean<{ value: number }>();
  return counter?.value ?? 0;
}