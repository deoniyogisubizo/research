/// <reference types="@serwist/next" />
/// <reference lib="webworker" />

import {
  Serwist,
  NetworkFirst,
  CacheFirst,
  ExpirationPlugin,
  CacheableResponsePlugin,
} from "serwist";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (string | { url: string; revision: string | null })[];
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  // v2: previous caches are purged on activate. v1 cached /api/patients/*
  // responses (including DELETE), which replayed stale "Record not found"
  // errors and resurrected deleted records. API traffic is never cached now.
  cacheId: "v2",
  precacheOptions: { cleanupOutdatedCaches: true },
  runtimeCaching: [
    // Pages and the app shell: network first so new deploys are picked up, with
    // a cache fallback so the app opens with no network.
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
      handler: new NetworkFirst({
        cacheName: "pages",
        networkTimeoutSeconds: 5,
        plugins: [new CacheableResponsePlugin({ statuses: [200] })],
      }),
    },
    // API responses are intentionally NOT cached. They are session-scoped and
    // include mutations (POST/PATCH/DELETE); caching them replays stale data
    // and resurrected deleted records. Offline reads come from IndexedDB.
    {
      matcher: ({ request, sameOrigin }) =>
        sameOrigin && ["style", "script", "font", "image"].includes(request.destination),
      handler: new CacheFirst({
        cacheName: "static-assets",
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 }),
        ],
      }),
    },
  ],
});

serwist.addEventListeners();