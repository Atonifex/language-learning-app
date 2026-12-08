/**
 * Service worker (built by Serwist via app/serwist/[path]/route.ts).
 * - Precaches the build's static assets (JS/CSS chunks) so Primer opens instantly.
 * - Warms the core app pages (Today, the Daily 15, card review, Rip Through, Story…)
 *   into a page cache at install, and caches every page visited, network-first, so
 *   the subway/plane loop works offline even for pages not opened yet (spec principle 4).
 * - Caches TTS audio cache-first: clips are immutable (keyed by a content hash), so
 *   once heard they play offline forever.
 * - Serves the public, read-only story content routes stale-while-revalidate (they
 *   are the same for everyone, so caching them leaks nothing).
 * - Never caches any other /api/* response (per-user and live).
 * - Falls back to /offline for navigations with no network and no cache.
 * Reviews made offline are stored in IndexedDB and synced by the page, not here,
 * because the page knows the auth session and can show sync status.
 */
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate, type SerwistPlugin } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

/** Pages the offline loop needs; warmed at install so they open offline before first use. */
const APP_PAGES = ["/", "/session", "/cards", "/cards/review", "/cards/rip", "/story", "/accent", "/more", "/offline"];
const PAGES_CACHE = "primer-pages";

/**
 * Pages are client shells that read IndexedDB, so the query string never changes the
 * HTML (/session?done=… is the same document as /session). Cache by path only, so a
 * page opened with a query is still found offline.
 */
const ignoreSearch: SerwistPlugin = {
  cacheKeyWillBeUsed: async ({ request }) => {
    const u = new URL(request.url);
    u.search = "";
    return u.href;
  },
};

/** Story content that is public and identical for every user (no auth, no personal data). */
const PUBLIC_STORY_API = /^\/api\/story\/(list|patterns|companions|content\/[^/]+)$/;

self.addEventListener("install", (event) => {
  // Best effort: a page that fails to fetch must not fail the install (that would cost
  // all offline support). Each new deploy re-warms them, so cached HTML always matches
  // the precached chunks of the active worker.
  event.waitUntil((async () => {
    const cache = await caches.open(PAGES_CACHE);
    await Promise.all(APP_PAGES.map(async (path) => {
      try {
        const res = await fetch(path, { credentials: "same-origin", cache: "reload" });
        if (res.ok && !res.redirected) await cache.put(new URL(path, self.location.origin).href, res);
      } catch {
        // offline during install or a transient error: runtime caching fills it later
      }
    }));
  })());
});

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
      // Public story content (library list, chapters, pattern labels, companions):
      // instant from cache, refreshed in the background, available offline.
      matcher: ({ url, sameOrigin, request }) => sameOrigin && request.method === "GET" && PUBLIC_STORY_API.test(url.pathname),
      handler: new StaleWhileRevalidate({
        cacheName: "primer-story",
        plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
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
    {
      // Page navigations: fresh when online, the cached shell when not (the pages read
      // their data from IndexedDB, so a cached shell is a working page).
      matcher: ({ request, url, sameOrigin }) => sameOrigin && request.mode === "navigate" && !url.pathname.startsWith("/api/"),
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE,
        networkTimeoutSeconds: 4,
        plugins: [ignoreSearch, new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [{ url: "/offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();
