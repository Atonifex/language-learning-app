/**
 * /onboarding/sort: Pleco import and triage ("Sort the Pile"), spec 6.1 step 3.
 * Lives outside the tab shell (an onboarding flow), with its own slim header.
 */
import Link from "next/link";
import { SortPile } from "@/components/onboarding/sort-pile/sort-pile";

export const metadata = { title: "Sort the Pile · Primer" };

export default function SortPage() {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-paper/95 px-4 py-2 backdrop-blur">
        <Link href="/cards" className="flex min-h-11 items-center gap-1 font-semibold text-accent-ink">← Cards</Link>
        <span className="font-extrabold">Sort the Pile</span>
        <span className="w-16" aria-hidden />
      </header>
      <main className="mx-auto w-full max-w-lg px-4 pb-16 pt-4">
        <SortPile />
      </main>
    </div>
  );
}
