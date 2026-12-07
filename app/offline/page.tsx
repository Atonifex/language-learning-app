/** Offline fallback served by the service worker when a page isn't cached. */
import Link from "next/link";

export default function Offline() {
  return (
    <main className="mx-auto max-w-md space-y-4 p-6 text-center">
      <div className="text-5xl" aria-hidden>📴</div>
      <h1 className="text-2xl font-extrabold">You&apos;re offline</h1>
      <p className="text-ink-soft">Your due cards and the current chapter are saved on this phone. Reviews sync when you&apos;re back online.</p>
      <Link href="/cards/rip" className="inline-flex min-h-12 items-center rounded-2xl bg-accent px-5 font-semibold text-white">Review offline</Link>
    </main>
  );
}
