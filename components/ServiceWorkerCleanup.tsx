"use client";

// Purges the broken v1 service worker and its poisoned caches.
//
// The v1 worker cached /api/patients/* responses (including DELETE) and used
// skipWaiting + clientsClaim, so browsers kept replaying stale JSON — deleted
// records reappeared and deletes failed with a cached "Record not found".
// The worker definition no longer caches API traffic (app/sw.ts, cacheId v2),
// but browsers that already installed v1 keep it until we tear it down here.

const POISONED_CACHES = [
  "api-patients",
  "serwist-precache-v2-undefined",
  // Any other serwist/precache cache names that may exist.
];

async function cleanup() {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    if (registrations.length > 0) {
      await Promise.all(registrations.map((registration) => registration.unregister()));
      // Cached API responses outlive the worker; drop them too.
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter(
              (name) =>
                POISONED_CACHES.includes(name) ||
                name.startsWith("serwist-") ||
                name.startsWith("precache") ||
                name.includes("api-patients"),
            )
            .map((name) => caches.delete(name)),
        );
      }
      // Reload once so the page is served fresh without the old worker.
      if (!sessionStorage.getItem("sw-cleanup-done")) {
        sessionStorage.setItem("sw-cleanup-done", "1");
        window.location.reload();
      }
    }
  } catch {
    // Cleanup is best-effort; never block the app on it.
  }
}

export function ServiceWorkerCleanup() {
  if (typeof window !== "undefined") {
    void cleanup();
  }
  return null;
}