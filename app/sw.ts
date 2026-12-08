/**
 * Service worker (built by Serwist via app/serwist/[path]/route.ts).
 * - Precaches the app shell so Primer opens instantly and offline.
 * - Caches TTS audio cache-first: clips are immutable (keyed by a content hash), so
 *   once heard they play offline forever.
 * - Never caches other /api/* responses (they are per-user and live).
 * - Falls back to /offline for navigations with no network and no cache.
 * Reviews made offline are stored in IndexedDB and synced by the page, not here,
 * because the page knows the auth session and can show sync status.
 */
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkOnly, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ url }) => url.pathname.startsWith("/api/tts"),
      handler: new CacheFirst({
        cacheName: "primer-tts",
        plugins: [new ExpirationPlugin({ maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 365 })],
      }),
    },
    {
      matcher: ({ url }) => url.pathname.startsWith("/api/define"),
      handler: new CacheFirst({ cacheName: "primer-define", plugins: [new ExpirationPlugin({ maxEntries: 5000 })] }),
    },
    {
      // Every other API response is per-user or live (partner invites, signed audio
      // URLs, spend). Never cache it: the default rules would keep authenticated
      // responses for 24 h, even after sign-out (security audit L3). Offline data
      // comes from IndexedDB, not from this cache.
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"),
      handler: new NetworkOnly(),
    },
    {
      // Cross-origin requests are Supabase (auth, rows, signed audio URLs) and OpenAI:
      // all per-user or live. The default rules would cache them for an hour.
      matcher: ({ sameOrigin }) => !sameOrigin,
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [{ url: "/offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();
