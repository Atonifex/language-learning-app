"use client";
/**
 * Progress dashboard (spec 6.11): skills radar, words known, structures used
 * unprompted, accent trend, minutes per day, story progress, the can-do checklist
 * (auto evidence + manual tick) and the Narrator's Weekly Report. All numbers come
 * from IndexedDB through the pure functions in lib/progress, so the page works
 * offline and shows exactly what the phone knows.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { clsx } from "clsx";
import type { CanDo } from "@/lib/schemas";
import { db, kvGet, kvSet } from "@/lib/local/db";
import { getLearnerModel, getProfile } from "@/lib/local/profile";
import { accentTrend, currentStreak, describeTrend, minutesPerDay, storyProgressRows, structuresUsed, wordCounts } from "@/lib/progress/stats";
import { canDoStatuses } from "@/lib/progress/can-do";
import { storedPartnerRatings } from "@/lib/progress/partner-merge";
import { fetchWeeklyReport, type WeeklyResult } from "@/lib/progress/weekly";
import { Button, Card, Chip, ProgressBar, SectionTitle, haptic } from "@/components/ui/primitives";
import { WeeklyReportView } from "@/components/feedback";
import { AccentLine, MinutesBars, SkillsRadar } from "./charts";

const MANUAL_KEY = "progress.canDoManual";

type Props = {
  stories: { slug: string; title: string; chapterCount: number }[];
  patternLabels: Record<string, string>;
  canDo: CanDo[];
  chapterCanDo: Record<string, string[]>;
};

const DOMAIN_LABEL: Record<CanDo["domain"], string> = { family: "Family", daily_life: "Daily life", friends: "Friends", travel: "Travel", business: "Business", media: "Media", accent: "Accent" };

async function loadAll(p: Props) {
  const d = db();
  const [learner, profile, lexicon, errorLog, attempts, sessions, runs, manual, partnerRatings] = await Promise.all([
    getLearnerModel(), getProfile(), d.lexicon.toArray(), d.errorLog.toArray(), d.attempts.toArray(), d.sessions.toArray(),
    d.storyRuns.toArray(), kvGet<Record<string, boolean>>(MANUAL_KEY, {}), storedPartnerRatings(),
  ]);
  const days = minutesPerDay(sessions, 14);
  const accent = accentTrend(attempts, 8);
  const structures = structuresUsed(learner, errorLog, new Set(Object.keys(p.patternLabels)));
  return {
    learner, profile, days, accent, structures,
    words: wordCounts(lexicon),
    streak: currentStreak(days),
    sessionsThisWeek: sessions.filter((s) => Date.now() - Date.parse(s.startedAt) < 7 * 86_400_000).length,
    stories: storyProgressRows(runs, p.stories),
    canDo: canDoStatuses(p.canDo, { attempts, errorLog, partnerRatings, completedChapters: runs.flatMap((r) => r.completedChapters), chapterCanDo: p.chapterCanDo, manual }),
    manual,
  };
}

export function ProgressView(props: Props) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["progress"], queryFn: () => loadAll(props) });
  const [weekly, setWeekly] = useState<WeeklyResult | "loading" | null>(null);

  if (isLoading || !data) return <Card><p className="text-ink-soft">Adding up your progress…</p></Card>;

  const minutesTotal = data.days.slice(-7).reduce((n, x) => n + x.minutes, 0);

  async function toggleManual(id: string) {
    haptic("good");
    const next = { ...data!.manual, [id]: !data!.manual[id] };
    await kvSet(MANUAL_KEY, next);
    await qc.invalidateQueries({ queryKey: ["progress"] });
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Level" value={data.learner.estLevel} sub={`HSK ${data.learner.hskBand === 7 ? "7-9" : data.learner.hskBand}`} />
        <Stat label="Words known" value={data.words.known.toLocaleString()} sub={`${data.words.learning} learning`} />
        <Stat label="Streak" value={`${data.streak}d`} sub={`${minutesTotal} min this week`} />
      </div>

      <SectionTitle>Skills</SectionTitle>
      <Card>
        <SkillsRadar scores={data.learner.skillScores} />
        <p className="mt-2 text-sm text-ink-soft">Scores out of 100, updated after each session. Complexity and register are your growth edges: they rise when you use richer structures and male-typical phrasing.</p>
      </Card>

      <SectionTitle>Minutes per day</SectionTitle>
      <Card>
        <MinutesBars days={data.days} goal={data.profile.dailyMinutes} />
        <p className="text-sm text-ink-soft">Last 14 days. {minutesTotal} minutes this week across {data.sessionsThisWeek} session{data.sessionsThisWeek === 1 ? "" : "s"}.</p>
      </Card>

      <SectionTitle>Accent trend</SectionTitle>
      <Card>
        {data.accent.length > 0 && <AccentLine points={data.accent} />}
        <p className="text-base text-ink">{describeTrend(data.accent)}</p>
      </Card>

      <SectionTitle>Structures you use on your own</SectionTitle>
      <Card>
        {data.structures.length === 0 ? (
          <p className="text-ink">None logged yet. When you use a pattern like 既然…就… in free speech without a prompt, it shows up here.</p>
        ) : (
          <>
            <p className="mb-3 text-ink"><strong>{data.structures.length}</strong> structure{data.structures.length === 1 ? "" : "s"} used unprompted in free speech.</p>
            <ul className="flex flex-wrap gap-2">{data.structures.map((s) => <li key={s}><Chip tone="green" className="zh">{props.patternLabels[s] ?? s}</Chip></li>)}</ul>
          </>
        )}
      </Card>

      <SectionTitle>Stories</SectionTitle>
      <Card className="space-y-3">
        {data.stories.length === 0 && <p className="text-ink">No story started yet. Open the Story tab to begin.</p>}
        {data.stories.map((s) => (
          <div key={s.slug} className="space-y-1">
            <div className="flex justify-between gap-2"><span className="zh font-semibold text-ink">{s.title}</span><span className="shrink-0 text-ink">{s.done}/{s.total}</span></div>
            <ProgressBar value={s.fraction} label={`${s.title} progress`} />
          </div>
        ))}
      </Card>

      <SectionTitle>Can-do checklist</SectionTitle>
      <ul className="space-y-2">
        {props.canDo.map((c) => {
          const st = data.canDo.find((x) => x.id === c.id)!;
          return (
            <li key={c.id}>
              <Card className={clsx("space-y-2 p-4", st.met && "border-good/40 bg-good-tint")}>
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={st.met}
                    aria-label={st.auto ? "Achieved from your practice data" : "Tick when you've done it for real"}
                    disabled={st.auto}
                    onClick={() => void toggleManual(c.id)}
                    className={clsx("grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 text-xl font-bold", st.met ? "border-good bg-good text-white" : "border-line bg-paper text-ink")}
                  >
                    {st.met ? "✓" : ""}
                  </button>
                  <div className="min-w-0 space-y-1">
                    <p className={clsx("font-semibold", st.met ? "text-good" : "text-ink")}>{c.text_en}</p>
                    <p className="text-sm text-ink">{DOMAIN_LABEL[c.domain]} · by {c.by}{st.auto ? " · achieved from your data" : ""}</p>
                  </div>
                </div>
                {!st.met && <ProgressBar value={st.progress} label={`${c.text_en} progress`} />}
                <p className="text-sm text-ink">{st.evidence}</p>
              </Card>
            </li>
          );
        })}
      </ul>

      <SectionTitle>Weekly Report</SectionTitle>
      <Card className="space-y-3">
        {weekly === null && <p className="text-ink">The Narrator looks back at your week: what you fixed, new structures, your accent, and what to focus on next.</p>}
        {weekly === "loading" && <p className="text-ink-soft">The Narrator is writing…</p>}
        {weekly && weekly !== "loading" && (weekly.ok ? <WeeklyReportView report={weekly.report} /> : <p className="rounded-2xl bg-warn-tint p-3 text-warn">{weekly.message}</p>)}
        <Button
          className="w-full"
          disabled={weekly === "loading"}
          onClick={async () => {
            setWeekly("loading");
            setWeekly(await fetchWeeklyReport({ minutes: data.days, sessions: data.sessionsThisWeek, accent: data.accent, structures: data.structures, partnerName: data.profile.partnerName }));
          }}
        >
          {weekly && weekly !== "loading" && weekly.ok ? "Write it again" : "Write this week's report"}
        </Button>
      </Card>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="p-3 text-center">
      <p className="text-sm font-semibold text-ink-soft">{label}</p>
      <p className="text-2xl font-extrabold text-ink">{value}</p>
      <p className="text-sm text-ink-soft">{sub}</p>
    </Card>
  );
}
