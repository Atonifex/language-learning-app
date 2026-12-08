"use client";
/**
 * Offline fallback served by the service worker when a page isn't cached.
 *
 * It links only to pages the worker actually holds (checked in the Cache Storage), so
 * "Review offline" can never send him back to this same page in a loop. If nothing is
 * cached yet (first visit was cut short), it says so instead of offering dead links.
 */
import Link from "next/link";
import { useEffect, useState } from "react";

const CANDIDATES = [
  { href: "/cards/review", label: "Review offline" },
  { href: "/cards/rip", label: "Rip through cards" },
  { href: "/session", label: "Today's session" },
  { href: "/", label: "Today" },
] as const;
type Candidate = (typeof CANDIDATES)[number];

/** Is this page in any Cache Storage cache (page cache or precache)? */
async function isCached(href: string): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  const url = new URL(href, window.location.origin).href;
  return !!(await caches.match(url, { ignoreSearch: true }));
}

export default function Offline() {
  const [available, setAvailable] = useState<Candidate[] | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all(CANDIDATES.map(async (c) => ((await isCached(c.href).catch(() => false)) ? c : null)))
      .then((xs) => { if (alive) setAvailable(xs.filter((x): x is Candidate => x !== null)); });
    return () => { alive = false; };
  }, []);

  return (
    <main className="mx-auto max-w-md space-y-4 p-6 text-center">
      <div className="text-5xl" aria-hidden>📴</div>
      <h1 className="text-2xl font-extrabold">You&apos;re offline</h1>
      <p className="text-ink-soft">Your due cards and the current chapter are saved on this phone. Reviews sync when you&apos;re back online.</p>
      {available && available.length > 0 && (
        <div className="flex flex-col items-center gap-2">
          {available.map((c, i) => (
            // A plain <a>: a full navigation goes through the service worker's page cache.
            <a key={c.href} href={c.href} className={i === 0 ? "inline-flex min-h-12 items-center rounded-2xl bg-accent px-5 font-semibold text-white" : "inline-flex min-h-12 items-center rounded-2xl border border-line bg-paper px-5 font-semibold text-ink"}>{c.label}</a>
          ))}
        </div>
      )}
      {available && available.length === 0 && (
        <>
          <p className="text-base text-ink">This screen isn&apos;t saved for offline use yet. Open Primer once with a connection and the practice screens will be ready next time.</p>
          <Link href="/" className="inline-flex min-h-12 items-center rounded-2xl border border-line bg-paper px-5 font-semibold text-ink">Try again</Link>
        </>
      )}
    </main>
  );
}
