"use client";
/**
 * The Today screen (spec 6.2): the one screen Ivan opens every day.
 *
 * Order of loading, for "a usable screen in under 2 seconds" (principle 4):
 *  1. `todaySnapshot()` from IndexedDB only: the start/resume button, ring, streak,
 *     cached story card and cached Narrator line render from this.
 *  2. After paint: the story card refreshes if the run moved, and the Narrator's line
 *     is fetched (once per day and per finished session; cached in kv).
 * Nothing on the network blocks the start button.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DailyRing } from "@/components/cards/daily-ring";
import { Card } from "@/components/ui/primitives";
import { fillNames } from "@/lib/story/playable";
import { narratorLineForToday, refreshStoryCard, todaySnapshot, type StoryCard } from "@/lib/session/today";
import { DebriefCard } from "./debrief-card";
import { NarratorLine } from "./narrator-line";
import { QuickModes } from "./quick-modes";
import { TodayStoryCard } from "./story-card";

export function TodayScreen() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["today"], queryFn: () => todaySnapshot(), staleTime: 0 });
  const [card, setCard] = useState<StoryCard | null>(null);
  const [line, setLine] = useState<{ zh: string; en: string } | null>(null);
  // True once the after-paint fetches have finished (or failed): placeholders then give
  // way to fallbacks instead of pulsing forever when he's offline on a first run.
  const [settled, setSettled] = useState(false);

  // After paint: refresh the story card (network only if the run moved), then the Narrator.
  useEffect(() => {
    if (!data) return;
    let alive = true;
    void (async () => {
      try {
        const c = (await refreshStoryCard()) ?? data.storyCard;
        if (!alive) return;
        setCard(c);
        const l = await narratorLineForToday({ storyCard: c, partnerName: data.partnerName, streak: data.rewards.streak });
        if (alive && l) setLine(l);
      } catch {
        // Offline or the API is down: the cached card and line (if any) stay on screen.
      } finally {
        if (alive) setSettled(true);
      }
    })();
    return () => { alive = false; };
  }, [data]);

  if (isLoading || !data) return <div className="space-y-3" aria-busy="true" aria-label="Opening Today"><div className="h-24 animate-pulse rounded-3xl bg-line" /><div className="h-20 animate-pulse rounded-3xl bg-line" /></div>;

  const fill = (s: string) => fillNames(s, { partnerName: data.partnerName, learnerName: data.learnerName });
  const storyCard = card ?? data.storyCard;
  // The cached line shows at once; the fetched one (same or newer) replaces it.
  const narrator = line ?? data.narrator?.line ?? null;
  const resume = data.resume;
  const doneToday = data.doneToday.length > 0 && !resume;
  const startLabel = resume
    ? `Resume · step ${Math.min(resume.currentStep + 1, resume.steps.length)} of ${resume.steps.length}`
    : doneToday ? "Go again" : `Start today's ${data.dailyMinutes}`;

  return (
    <div className="space-y-4" data-testid="today">
      <h1 className="sr-only">Today</h1>
      <NarratorLine line={narrator} settled={settled} />

      {data.debriefs[0] && <DebriefCard d={data.debriefs[0]} onDone={() => void qc.invalidateQueries({ queryKey: ["today"] })} />}

      <div className="space-y-1">
        <Link href="/session" data-testid="start-session"
          className="flex min-h-20 w-full items-center justify-center gap-3 rounded-3xl bg-accent px-6 text-xl font-extrabold text-white shadow-md active:scale-[0.99]">
          <span aria-hidden>{resume ? "▶" : doneToday ? "🎁" : "☀️"}</span> {startLabel}
        </Link>
        <p className="text-center text-sm text-ink-soft">
          {resume ? `${resume.steps[resume.currentStep]?.title ?? ""} is next. Everything so far is saved.`
            : doneToday ? "Today's session is done. A bonus round is always welcome."
              : data.due.total > 0 ? `${data.due.total} card${data.due.total === 1 ? "" : "s"} ready · story · Upgrade Report · accent` : "Story · Upgrade Report · accent"}
        </p>
      </div>

      <TodayStoryCard card={storyCard} fill={fill} settled={settled} />

      <QuickModes />

      <Card className="p-4" data-testid="today-ring">
        <DailyRing progress={data.rewards.progress} todayXp={data.rewards.todayXp} goal={data.rewards.goal} streak={data.rewards.streak} freezes={data.rewards.freezes} size={80} />
      </Card>

      {!data.onboarded && (
        <Link href="/onboarding" className="block rounded-3xl border border-line bg-paper p-4" data-testid="onboarding-nudge">
          <p className="text-base font-bold text-ink">Let the Narrator get to know you</p>
          <p className="text-base text-ink-soft">A short placement and your partner&apos;s name make every story fit you. About 10 minutes, whenever you like. ▸</p>
        </Link>
      )}
    </div>
  );
}
