"use client";
/**
 * Cards hub: what's due, today's new-card allowance, the daily goal ring and streak,
 * and the doors into review, Rip Through, Pleco import, browsing and leeches.
 * Everything reads from IndexedDB, so the hub works offline.
 */
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button, Card, SectionTitle } from "@/components/ui/primitives";
import { DailyRing } from "@/components/cards/daily-ring";
import { LeechPanel } from "@/components/cards/leech-panel";
import { db } from "@/lib/local/db";
import { backfillExamples } from "@/lib/pleco/examples";
import { rewardsSnapshot } from "@/lib/rewards/engine";
import { notesFromStarred } from "@/lib/srs/factory";
import { listLeeches } from "@/lib/srs/leech";
import { getDueCount } from "@/lib/srs/queue";
import { todayStats } from "@/lib/srs/review";
import { seedStarterDeck } from "@/lib/srs/starter";
import { useUi } from "@/lib/store/ui";

const DRILLS: [string, string][] = [["listening", "🎧 Listening"], ["tone", "🎵 Tones"], ["cloze", "▢ Cloze"], ["say_it", "🗣️ Say it"], ["pattern", "🧩 Patterns"], ["register", "😎 Register"], ["fast_speech", "⚡ Fast speech"]];

async function hubData() {
  const [due, stats, rewards, notes, leeches, plecoState] = await Promise.all([
    getDueCount(), todayStats(), rewardsSnapshot(), db().notes.count(), listLeeches(), db().kv.get("sortPile:v1"),
  ]);
  return { due, stats, rewards, notes, leeches, plecoPhase: (plecoState?.value as { phase?: string } | undefined)?.phase };
}

export default function CardsHub() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data, isLoading } = useQuery({ queryKey: ["cards-hub"], queryFn: hubData, staleTime: 0 });
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    // Background chores: starred words → cards, and example sentences for new notes.
    void notesFromStarred().then((r) => { if (r.created.length) void qc.invalidateQueries({ queryKey: ["cards-hub"] }); });
    void backfillExamples(50).then((n) => { if (n) void qc.invalidateQueries({ queryKey: ["cards-hub"] }); });
  }, [qc]);

  const refresh = () => void qc.invalidateQueries({ queryKey: ["cards-hub"] });

  const seed = async () => {
    setSeeding(true);
    const r = await seedStarterDeck();
    setSeeding(false);
    toast(r.created.length ? `Added ${r.created.length} starter notes (${r.cards} cards).` : "Starter deck is already in.", "good");
    refresh();
  };

  const due = data?.due;
  const total = due?.total ?? 0;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Cards</h1>

      <Card className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-5xl font-extrabold text-ink" aria-live="polite">{isLoading ? "…" : total}</div>
            <div className="text-base text-ink">{due ? `${due.due} due · ${due.fresh} new today` : "Loading…"}</div>
            {due && due.overCap > 0 && <div className="text-sm text-ink-soft">{due.overCap} more are waiting; spreading them over the next days keeps today light.</div>}
          </div>
          <div className="text-right text-sm text-ink-soft">{data ? `${data.stats.reviewsDone + data.stats.newIntroduced} reviewed today` : ""}</div>
        </div>
        {data && data.notes === 0 ? (
          // Empty deck: the one useful next step is the primary button, not a disabled review.
          <>
            <p className="text-base text-ink">No cards yet. The starter deck gets you reviewing in one tap; your Pleco words can follow.</p>
            <Button size="lg" className="w-full" disabled={seeding} onClick={() => void seed()} data-testid="seed-starter">{seeding ? "Adding…" : "✨ Add the starter deck"}</Button>
          </>
        ) : (
          <>
            <Link href="/cards/review" className="block"><Button size="lg" className="w-full" disabled={!data}>{total > 0 ? "Start review" : "Practice ahead"}</Button></Link>
            <Link href="/cards/rip" className="block"><Button size="lg" variant="secondary" className="w-full" disabled={!data}>⚡ Rip Through</Button></Link>
          </>
        )}
      </Card>

      {data && data.notes > 0 && (
        <div>
          <SectionTitle>Drill a skill</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {DRILLS.map(([type, label]) => (
              <Link key={type} href={`/cards/review?type=${type}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-4 text-base font-semibold text-ink hover:border-accent">{label}</Link>
            ))}
          </div>
        </div>
      )}

      {data && <Card><DailyRing progress={data.rewards.progress} todayXp={data.rewards.todayXp} goal={data.rewards.goal} streak={data.rewards.streak} freezes={data.rewards.freezes} /></Card>}

      <SectionTitle>Add cards</SectionTitle>
      <Card className="space-y-3">
        <Link href="/onboarding/sort" className="block">
          <Button variant="secondary" className="w-full">📥 {data?.plecoPhase === "triage" ? "Continue sorting your Pleco pile" : "Import from Pleco (Sort the Pile)"}</Button>
        </Link>
        {data && data.notes > 0 && data.notes < 30 && <Button variant="secondary" className="w-full" disabled={seeding} onClick={() => void seed()}>{seeding ? "Adding…" : "✨ Add the starter deck (family, male register, fast speech, patterns)"}</Button>}
        <p className="text-sm text-ink-soft">Cards also appear automatically from stories (⭐ a word), Upgrade Reports and your error log.</p>
      </Card>

      <SectionTitle action={<Link href="/cards/browse" className="-mr-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-accent-ink underline">Browse all</Link>}>Your notes</SectionTitle>
      <Card><p className="text-base text-ink">{data ? `${data.notes} notes` : "…"} · <Link href="/cards/browse" className="inline-flex min-h-11 items-center font-semibold text-accent-ink underline">search and manage</Link></p></Card>

      <SectionTitle>Leeches</SectionTitle>
      {data && <LeechPanel items={data.leeches} onChange={refresh} />}
    </div>
  );
}
