"use client";
/**
 * Story library (spec 6.3/6.4): the story to continue (with the cliffhanger that's
 * been waiting), every story with progress, skeleton stories marked "coming soon",
 * Ivan's own Remix stories, side quests, rewards collected, and the doors to the
 * Arcade and Free Talk. The language toggle (中文 / Español) switches the shelf;
 * Spanish stories are the legacy ones, normalised to the same player.
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import type { StoryRun } from "@/lib/local/db";
import { useUi } from "@/lib/store/ui";
import { getProfile } from "@/lib/local/profile";
import { Card, Chip, ProgressBar, SectionTitle } from "@/components/ui/primitives";
import { fetchLibrary } from "@/lib/story/client";
import { fillNames } from "@/lib/story/playable";
import { getRewards, listRemixes, listRuns, type StoryRewards } from "@/lib/story/run-store";
import { storyProgress } from "@/lib/story/run";
import type { PlayableStory, SideQuest, StorySummary } from "@/lib/story/types";
import { Avatar } from "./avatar";
import { NarratorCard } from "./narrator-card";

export function StoryLibrary() {
  const lang = useUi((s) => s.lang) === "es" ? "es" : "zh";
  const setLang = useUi((s) => s.setLang);
  const [stories, setStories] = useState<StorySummary[] | null>(null);
  const [quests, setQuests] = useState<SideQuest[]>([]);
  const [runs, setRuns] = useState<StoryRun[]>([]);
  const [remixes, setRemixes] = useState<PlayableStory[]>([]);
  const [rewards, setRewards] = useState<StoryRewards | null>(null);
  const [names, setNames] = useState({ partnerName: "小雨", learnerName: "Ivan" });
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    void Promise.all([listRuns(), listRemixes(), getRewards(), getProfile()]).then(([r, m, w, p]) => {
      if (!alive) return;
      setRuns(r); setRemixes(m); setRewards(w);
      setNames({ partnerName: p.partnerName || "小雨", learnerName: p.displayName || "Ivan" });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    fetchLibrary(lang).then((l) => { if (alive) { setStories(l.stories); setQuests(l.sideQuests); setError(false); } }).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [lang]);

  const fill = (s: string) => fillNames(s, names);
  const runOf = useMemo(() => new Map(runs.map((r) => [r.storySlug, r])), [runs]);
  const current = useMemo(() => {
    const known = new Set([...(stories ?? []).map((s) => s.slug), ...remixes.map((r) => r.slug)]);
    return runs.filter((r) => r.outcome !== "complete" && known.has(r.storySlug)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  }, [runs, stories, remixes]);
  // Life Hook rehearsals live in the same local store (so the player can load them) but
  // belong to Life Hooks, not to his Story Remix shelf.
  const shownRemixes = remixes.filter((r) => r.source !== "lifehook");
  const currentStory = current ? stories?.find((s) => s.slug === current.storySlug) ?? remixes.find((r) => r.slug === current.storySlug) : undefined;
  const lastCliff = current && currentStory ? (() => {
    const chs = currentStory.chapters as { id: string; cliffhanger: string; title: { zh: string; en: string }; number: number }[];
    const prev = chs.filter((c) => current.completedChapters.includes(c.id)).slice(-1)[0];
    const now = chs.find((c) => c.id === current.chapterId);
    return { prev, now };
  })() : undefined;

  return (
    <div className="space-y-5" data-testid="story-library">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Stories</h1>
        <div className="flex rounded-full border border-line bg-paper p-1" role="radiogroup" aria-label="Language">
          {(["zh", "es"] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)}
              className={clsx("min-h-11 rounded-full px-3 text-sm font-bold", lang === l ? "bg-accent text-white" : "text-ink")}>{l === "zh" ? "中文" : "Español"}</button>
          ))}
        </div>
      </header>

      {lang === "zh" && <NarratorCard compact moment="session_open" partnerName={names.partnerName} />}

      {current && currentStory && lastCliff?.now && (
        <Link href={`/story/${current.storySlug}`} className="block" data-testid="continue-story">
          <Card className="space-y-2 border-2 border-accent p-4">
            <div className="text-sm font-bold uppercase text-accent-ink">Continue</div>
            <div className="text-xl font-extrabold"><span className="zh">{fill(currentStory.title.zh)}</span> · {fill(currentStory.title.en)}</div>
            <div className="text-base">Chapter {lastCliff.now.number}: <span className="zh">{fill(lastCliff.now.title.zh)}</span></div>
            {lastCliff.prev && <p className="rounded-2xl bg-ink p-3 text-base italic text-white">“{fill(lastCliff.prev.cliffhanger)}”</p>}
            <ProgressBar value={storyProgress(current, "chapterCount" in currentStory ? currentStory : { chapterCount: currentStory.chapters.length })} label="Story progress" />
          </Card>
        </Link>
      )}

      <section className="space-y-2">
        <SectionTitle>{lang === "zh" ? "Story library" : "Historias"}</SectionTitle>
        {error && <Card className="p-4"><p className="text-base text-bad">Couldn&apos;t load stories. Check your connection.</p></Card>}
        {!stories && !error && [0, 1, 2].map((k) => <div key={k} className="h-28 animate-pulse rounded-3xl bg-line" />)}
        {stories?.map((s) => {
          const run = runOf.get(s.slug);
          const soon = s.playableChapters === 0;
          const p = storyProgress(run, s);
          const body = (
            <Card className={clsx("space-y-2 p-4", soon && "opacity-80")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-extrabold"><span className="zh">{fill(s.title.zh)}</span></div>
                  <div className="text-base font-semibold text-ink-soft">{fill(s.title.en)}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Chip tone="blue">{s.level}{s.levelMax ? `–${s.levelMax}` : ""}</Chip>
                  {soon ? <Chip tone="neutral">Coming soon</Chip> : s.status === "skeleton" ? <Chip tone="amber">{s.playableChapters}/{s.chapterCount} ch</Chip> : run?.outcome === "complete" ? <Chip tone="green">Done ✓</Chip> : null}
                </div>
              </div>
              <p className="text-base">{fill(s.tagline)}</p>
              <div className="flex items-center gap-1">{s.cast.slice(0, 6).map((c) => <Avatar key={c.id} id={c.id} name={fill(c.name)} emoji={c.emoji} size="sm" />)}</div>
              {!soon && <ProgressBar value={p} label={`${Math.round(p * 100)}% complete`} />}
            </Card>
          );
          return soon ? <div key={s.slug} aria-disabled>{body}</div> : <Link key={s.slug} href={`/story/${s.slug}`} className="block" data-testid={`story-${s.slug}`}>{body}</Link>;
        })}
      </section>

      {lang === "zh" && (
        <section className="space-y-2">
          <SectionTitle action={<Link href="/story/remix" className="inline-flex min-h-11 items-center text-sm font-bold text-accent-ink">New remix +</Link>}>Your stories</SectionTitle>
          {shownRemixes.length === 0 ? (
            <Link href="/story/remix" className="block"><Card className="p-4"><p className="text-base">✍️ <b>Remix:</b> write a premise in a sentence and get a 3-chapter story at your level.</p></Card></Link>
          ) : shownRemixes.map((r) => (
            <Link key={r.slug} href={`/story/${r.slug}`} className="block"><Card className="p-3"><span className="zh font-bold">{r.title.zh}</span> · {r.title.en}<ProgressBar className="mt-2" value={storyProgress(runOf.get(r.slug), r)} label="Progress" /></Card></Link>
          ))}
        </section>
      )}

      {quests.length > 0 && (
        <section className="space-y-2">
          <SectionTitle>Side quests · 2–4 min</SectionTitle>
          <div className="grid grid-cols-1 gap-2">
            {quests.map((q) => (
              <Link key={q.id} href={`/story/side/${q.id}`} className="block"><Card className="p-3">
                <div className="flex items-center justify-between"><span className="zh text-lg font-bold">{q.title.zh}</span><Chip tone="neutral">{q.minutes} min</Chip></div>
                <p className="text-base text-ink-soft">{q.title.en}: {q.setup_en}</p>
              </Card></Link>
            ))}
          </div>
        </section>
      )}

      <section className="grid grid-cols-2 gap-2">
        <Link href="/arcade" className="block" data-testid="link-arcade"><Card className="p-4 text-center"><div className="text-3xl" aria-hidden>🕹️</div><div className="font-bold">Arcade</div><div className="text-sm text-ink-soft">19 mini-games</div></Card></Link>
        <Link href="/talk" className="block" data-testid="link-talk"><Card className="p-4 text-center"><div className="text-3xl" aria-hidden>💬</div><div className="font-bold">Free Talk</div><div className="text-sm text-ink-soft">Chat with companions</div></Card></Link>
      </section>

      {rewards && (rewards.tales.length + rewards.postcards.length + rewards.phrasePacks.length + rewards.companions.length) > 0 && (
        <section className="space-y-2">
          <SectionTitle>Collected</SectionTitle>
          <Card className="space-y-1 p-4 text-base">
            {rewards.tales.length > 0 && <div>📖 Primer Tales: {rewards.tales.map((t) => <span key={t.id} className="zh mr-2">{t.title.zh}</span>)}</div>}
            {rewards.phrasePacks.length > 0 && <div>📦 Phrase packs: {rewards.phrasePacks.map((p) => <span key={p.slug} className="block">{p.text}{p.cards ? ` · ${p.cards} card${p.cards === 1 ? "" : "s"}` : ""}</span>)}</div>}
            {rewards.postcards.length > 0 && <div>💌 Postcards: {rewards.postcards.map((p) => <span key={p.slug} className="block">{p.text}</span>)}</div>}
            {rewards.companions.length > 0 && <div>🤝 Companions unlocked: {rewards.companions.length}</div>}
          </Card>
        </section>
      )}
    </div>
  );
}
