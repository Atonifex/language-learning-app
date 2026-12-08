"use client";
/** Life Hooks (spec 6.11): rehearse a real upcoming event, then tell the Narrator how it went. */
import Link from "next/link";
import { LifeHooksView } from "./life-hooks-view";

export default function LifeHooksPage() {
  return (
    <div className="space-y-4">
      <Link href="/more" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink">← More</Link>
      <h1 className="text-2xl font-extrabold">Life Hooks <span className="zh text-ink-soft">生活预演</span></h1>
      <p className="text-ink-soft">Tell the Narrator about something real coming up. Primer writes a 5-minute rehearsal chapter with characters you know, and asks how it went afterwards.</p>
      <LifeHooksView />
    </div>
  );
}
