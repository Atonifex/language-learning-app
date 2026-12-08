"use client";
/** End screen: "You know about N words. M queued. Up to 15 new a day." */
import Link from "next/link";
import { Button, Card } from "@/components/ui/primitives";
import { plural } from "@/lib/format/plural";

export function DoneStep({ knownWords, queued, later, newPerDay, remaining, onContinue }: { knownWords: number; queued: number; later: number; newPerDay: number; remaining: number; onContinue?: () => void }) {
  return (
    <Card className="space-y-4 text-center">
      <div className="text-5xl" aria-hidden>📚</div>
      <h2 className="text-2xl font-extrabold">You know about {plural(knownWords, "word")}.</h2>
      <p className="text-xl text-ink">{queued.toLocaleString()} queued. Up to {newPerDay} new a day.</p>
      <p className="text-base text-ink">Each kept word gets two example sentences in the background, so you study them in context.</p>
      {later > 0 && <p className="text-base text-ink-soft">{later === 1 ? "1 harder word is" : `${later.toLocaleString()} harder words are`} parked in a “later” pile for when you&apos;re ready.</p>}
      {remaining > 0 && onContinue && <Button variant="secondary" className="w-full" onClick={onContinue}>Keep sorting ({remaining.toLocaleString()} left)</Button>}
      <Link href="/cards/review" className="block"><Button size="lg" className="w-full">Start reviewing</Button></Link>
      <Link href="/cards" className="block"><Button variant="ghost" className="w-full">Back to cards</Button></Link>
    </Card>
  );
}
