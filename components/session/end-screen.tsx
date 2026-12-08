"use client";
/**
 * The Daily 15 end screen (spec 6.2): what got better today, made concrete from data;
 * one sentence to try on his partner tonight (with audio); a tease for the next
 * chapter; a bonus round offer; and the rewards. The summary is computed once, saved
 * into the session (stepState._end) together with the rewards grant, so reopening the
 * end screen never grants twice and the Narrator can say "last time…" tomorrow.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SessionPlan, UpgradeReport } from "@/lib/schemas";
import { getProfile, personalize } from "@/lib/local/profile";
import { Button, Card, Chip, SectionTitle } from "@/components/ui/primitives";
import { AudioButton } from "@/components/feedback";
import { ZhText } from "@/components/zh/zh-text";
import { patternLabel } from "@/lib/feedback/pattern-labels";
import { useUi } from "@/lib/store/ui";
import { grantSessionRewards } from "@/lib/session/rewards";
import { END_KEY, getStepState, minutesPractised } from "@/lib/session/store";
import { highlightOf, loadBetter, pickPartnerSentence, recentTonightSentences, type Better, type PartnerLine } from "@/lib/session/summary";
import { refreshLearnerModelSoon } from "@/lib/progress/learner-update";
import { refreshStoryCard, type EndFacts, type StoryCard } from "@/lib/session/today";
import { StoryPayload } from "@/lib/session/types";

export type EndSummary = EndFacts & { better: Better; xp: number; tonight?: string; tonightSource?: PartnerLine["source"] };

/** Say where tonight's sentence came from, honestly: only his own lines are "your own sentence". */
const TONIGHT_LABEL: Record<PartnerLine["source"], string> = {
  upgrade: "Your own sentence from today, upgraded.",
  speak: "A line from your part in today's scene.",
  story: "A line from today's scene.",
  model: "A native-style model line for today's fix.",
};

const STATUS_LABEL = { improving: "improving (3 right in a row)", fixed: "fixed (stuck for a week)" } as const;

export function EndScreen({ plan, onSummary }: { plan: SessionPlan; onSummary: (s: EndSummary) => void }) {
  const fire = useUi((s) => s.reward);
  const saved = plan.stepState[END_KEY] as EndSummary | undefined;
  const [summary, setSummary] = useState<EndSummary | null>(saved ?? null);
  const [names, setNames] = useState({ partnerName: "小雨", displayName: "Ivan" });
  const [card, setCard] = useState<StoryCard | null>(null);
  const granted = useRef(!!saved);

  const storyStep = plan.steps.find((s) => s.kind === "story_beat");
  const story = storyStep ? getStepState<{ lines: PartnerLine[]; chapterEnded: boolean; cliffhanger: string; nextChapter: string }>(plan, storyStep.id) : {};
  const reportStep = plan.steps.find((s) => s.kind === "upgrade_report");
  const report = reportStep ? getStepState<{ report: UpgradeReport }>(plan, reportStep.id).report : undefined;
  const drillStep = plan.steps.find((s) => s.kind === "accent_drill");
  const drill = drillStep ? getStepState<{ clean: number; scored: number; total: number; title: string; skipped: boolean }>(plan, drillStep.id) : {};

  useEffect(() => {
    void getProfile().then((p) => setNames({ partnerName: p.partnerName, displayName: p.displayName }));
    void refreshStoryCard().then(setCard);
    if (granted.current) return;
    granted.current = true;
    void (async () => {
      const better = await loadBetter(plan, drill.total && !drill.skipped ? { clean: drill.clean ?? 0, scored: drill.scored ?? 0, total: drill.total, title: drill.title ?? "Accent" } : undefined);
      // After "what got better" is read (it compares with the model as it was), move the
      // learner model so the Progress radar reflects today's session.
      refreshLearnerModelSoon();
      const { xp } = await grantSessionRewards(plan, fire);
      // Pick tonight's sentence once, avoiding the last week's picks, and keep it with the
      // summary so a reload shows the same one.
      const recent = await recentTonightSentences(plan.id).catch(() => []);
      const pick = pickPartnerSentence(report, story.lines ?? [], recent);
      const s: EndSummary = { better, xp, minutes: minutesPractised(plan), ...highlightOf(better, patternLabel), tonight: pick?.zh, tonightSource: pick?.source };
      setSummary(s);
      onSummary(s);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per finished session

  // The saved pick (stable across reloads, varied across days). Summaries saved before
  // the pick was stored fall back to the plain pick; nothing shows until the summary is
  // ready, so the sentence never flickers from one line to another.
  const tonight: PartnerLine | null = !summary ? null
    : summary.tonight ? { zh: summary.tonight, source: summary.tonightSource ?? "story", en: (story.lines ?? []).find((l) => l.zh === summary.tonight)?.en }
    : pickPartnerSentence(report, story.lines ?? []);
  const slug = storyStep ? StoryPayload.safeParse(storyStep.payload).data?.slug : undefined;
  const b = summary?.better;

  return (
    <div className="space-y-4" data-testid="end-screen">
      <header className="text-center">
        <div className="text-5xl" aria-hidden>🏮</div>
        <h1 className="text-2xl font-extrabold">Today&apos;s {plan.minutes} done</h1>
        <p className="text-base text-ink-soft">{summary ? `${Math.max(1, Math.round(summary.minutes ?? 0))} min practised${summary.xp ? ` · +${summary.xp} XP` : ""}` : "Adding it up…"}</p>
      </header>

      <SectionTitle>What got better today</SectionTitle>
      <Card className="space-y-3" data-testid="what-got-better">
        {!b && <div className="h-16 animate-pulse rounded-2xl bg-line" aria-busy="true" />}
        {b && b.improved.map((x) => (
          <div key={x.key} className="rounded-2xl bg-good-tint p-3 text-ink">
            <Chip tone="green">{STATUS_LABEL[x.to]}</Chip>
            <p className="mt-1 text-base"><span className="zh line-through decoration-bad/60">{x.example}</span>{x.correction && <> → <span className="zh font-semibold">{x.correction}</span></>}</p>
          </div>
        ))}
        {b && b.cards.reviewed > 0 && (
          <p className="text-base">🃏 <b>{b.cards.reviewed}</b> card{b.cards.reviewed === 1 ? "" : "s"} reviewed, <b>{Math.round(b.cards.accuracy * 100)}%</b> right on the first try{b.cards.missed ? `; ${b.cards.missed} will come back soon` : ""}.</p>
        )}
        {b && b.newStructures.length > 0 && (
          <div>
            <p className="text-base">🧩 New structures you used:</p>
            <div className="mt-1 flex flex-wrap gap-2">{b.newStructures.map((s) => <Chip key={s} tone="gold"><span className="zh">{patternLabel(s)}</span></Chip>)}</div>
          </div>
        )}
        {b?.drill && (b.drill.scored > 0
          ? <p className="text-base">🎵 {b.drill.title}: <b>{b.drill.clean}/{b.drill.scored}</b> recorded take{b.drill.scored === 1 ? "" : "s"} clean (85+).</p>
          : <p className="text-base">🎵 {b.drill.title}: {b.drill.total} items heard. Record a take next time to see where your pitch lands.</p>)}
        {b && b.improved.length === 0 && b.cards.reviewed === 0 && b.newStructures.length === 0 && !b.drill && (
          <p className="text-base">Today was reps. A fix shows up here once it sticks: three right in a row moves it to improving.</p>
        )}
        {b && b.improved.length === 0 && (b.cards.reviewed > 0 || b.drill) && (
          <p className="text-sm text-ink-soft">No error moved status today; three right in a row moves one to improving.</p>
        )}
      </Card>

      {tonight && (
        <>
          <SectionTitle>Try this on {names.partnerName} tonight</SectionTitle>
          <Card className="space-y-2" data-testid="tonight">
            <div className="flex items-start gap-2">
              <div className="flex-1"><ZhText text={personalize(tonight.zh, names)} size="lg" /></div>
              <AudioButton text={personalize(tonight.zh, names)} label="Hear the sentence" />
            </div>
            {tonight.en && <p className="text-base text-ink-soft">{personalize(tonight.en, names)}</p>}
            <p className="text-sm text-ink-soft">{TONIGHT_LABEL[tonight.source]}</p>
          </Card>
        </>
      )}

      {(story.cliffhanger || card) && (
        <>
          <SectionTitle>Next time</SectionTitle>
          <div className="space-y-1 rounded-3xl bg-ink p-5 text-white shadow-sm" data-testid="next-tease">
            {story.chapterEnded && story.cliffhanger ? (
              <>
                <p className="text-base italic">{story.cliffhanger}</p>
                {story.nextChapter && <p className="text-sm font-semibold text-gold-tint">Next: <span className="zh">{story.nextChapter}</span></p>}
              </>
            ) : card ? (
              <>
                <p className="text-sm font-semibold text-gold-tint"><span className="zh">第{card.chapterNumber}章 {personalize(card.chapterTitle.zh, names)}</span> continues</p>
                <p className="text-base italic">{personalize(card.hook ?? card.tagline, names)}</p>
              </>
            ) : null}
          </div>
        </>
      )}

      <SectionTitle>Bonus round?</SectionTitle>
      <div className="grid grid-cols-2 gap-2" data-testid="bonus">
        <Link href="/cards/review" className="grid min-h-14 place-items-center rounded-2xl border border-line bg-paper px-3 text-center font-semibold text-ink">🃏 More cards</Link>
        <Link href={`/story/${slug ?? card?.slug ?? "meet-the-family"}`} className="grid min-h-14 place-items-center rounded-2xl border border-line bg-paper px-3 text-center font-semibold text-ink">📖 Next scene</Link>
      </div>
      <Link href="/" className="block"><Button className="w-full" size="lg">Back to Today</Button></Link>
    </div>
  );
}
