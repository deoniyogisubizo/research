/// <reference types="@serwist/next" />
/// <reference lib="webworker" />

import {
  Serwist,
  NetworkFirst,
  StaleWhileRevalidate,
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
    // Patient list and record reads: stale-while-revalidate.
    {
      matcher: ({ url, sameOrigin }) =>
        sameOrigin && (url.pathname === "/api/patients" || url.pathname.startsWith("/api/patients/")),
      handler: new StaleWhileRevalidate({
        cacheName: "api-patients",
        plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })],
      }),
    },
    // Static assets: cache first, they are content-hashed by Next.js.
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