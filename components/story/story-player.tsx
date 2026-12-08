"use client";
/**
 * The story player (spec 6.3): loads the story and Ivan's run from IndexedDB, renders
 * the chapter as a scroll of beats (past beats read back, the current one live),
 * saves the run after every change, pre-generates `generated` beats when a chapter
 * starts (and the next chapter's when this one ends), and closes every chapter with
 * the Narrator, the Upgrade Report over his own lines (cards made automatically) and
 * the cliffhanger's pull into the next chapter.
 *
 * The difficulty dial (B1 / B1+ / B2) sets voice speed, pinyin and how much English
 * help appears; it is per story and saved.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import type { StoryRun } from "@/lib/local/db";
import { getProfile } from "@/lib/local/profile";
import { prefetchAudio } from "@/lib/audio/speak";
import { Button, Card, Chip, ProgressBar } from "@/components/ui/primitives";
import { DIALS, defaultDial, voiceRate } from "@/lib/story/difficulty";
import { fetchStory, generatePassages } from "@/lib/story/client";
import { fillNames } from "@/lib/story/playable";
import { getTurns, newRun, nextChapterId, nextPlayableIndex, playedIndices, reduceRun, type RunAction } from "@/lib/story/run";
import { refreshLearnerModelSoon } from "@/lib/progress/learner-update";
import { getDial, grantStoryRewards, loadRun, saveRun, setDial as saveDial, type StoryRewards } from "@/lib/story/run-store";
import type { DialLevel, PlayableStory } from "@/lib/story/types";
import { StoryContext, type StoryCtx } from "./story-context";
import { BeatView } from "./beats";
import { NarratorCard } from "./narrator-card";
import { StoryUpgradeReport } from "./upgrade-report";
import { Avatar } from "./avatar";
import { characterEmoji } from "@/lib/story/avatar";

const NARRATOR_VOICE = "zh-CN-YunyeNeural";

export function StoryPlayer({ slug }: { slug: string }) {
  const [story, setStory] = useState<PlayableStory | null>(null);
  const [run, setRun] = useState<StoryRun | null>(null);
  const [names, setNames] = useState({ partnerName: "小雨", learnerName: "Ivan" });
  const [dialLevel, setDialLevel] = useState<DialLevel>("B1+");
  const [showEnglish, setShowEnglish] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rewards, setRewards] = useState<StoryRewards | null>(null);
  const runRef = useRef<StoryRun | null>(null);
  const generating = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [s, saved, profile] = await Promise.all([fetchStory(slug), loadRun(slug), getProfile()]);
        if (!alive) return;
        let r = saved ?? newRun(s);
        // Skeleton chapters have no beats yet: start at the first chapter that does.
        if (!s.chapters.find((c) => c.id === r.chapterId)?.beats.length) {
          const first = s.chapters.find((c) => c.beats.length > 0);
          if (first) r = { ...r, chapterId: first.id, beatIndex: 0 };
        }
        runRef.current = r;
        setStory(s);
        setRun(r);
        setNames({ partnerName: profile.partnerName || "小雨", learnerName: profile.displayName || "Ivan" });
        setDialLevel(await getDial(slug, defaultDial(s.level)));
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Couldn't load this story.");
      }
    })();
    return () => { alive = false; };
  }, [slug]);

  /** Every run change goes through here: reduce, keep the ref current, persist. */
  const dispatch = useCallback((a: RunAction) => {
    const cur = runRef.current;
    if (!cur) return;
    const next = reduceRun(cur, a);
    runRef.current = next;
    setRun(next);
    void saveRun(next);
  }, []);

  const chapter = useMemo(() => story?.chapters.find((c) => c.id === run?.chapterId), [story, run?.chapterId]);
  const beats = useMemo(() => chapter?.beats ?? [], [chapter]);
  const cur = run ? nextPlayableIndex(beats, run, run.beatIndex) : 0;
  const chapterOver = !!run && !!chapter && cur >= beats.length;
  const dial = DIALS[dialLevel];

  const pregenerate = useCallback((chapterId: string) => {
    const s = story;
    const r = runRef.current;
    if (!s || !r || generating.current.has(chapterId)) return;
    const ch = s.chapters.find((c) => c.id === chapterId);
    if (!ch?.beats.some((b) => b.type === "generated" && !r.generated[b.id])) return;
    generating.current.add(chapterId);
    generatePassages(s, chapterId, r)
      .then((ps) => { for (const [id, p] of Object.entries(ps)) dispatch({ type: "cache_generated", beatId: id, content: p }); })
      .catch(() => generating.current.delete(chapterId));
  }, [story, dispatch]);

  // Chapter start: generate this chapter's passages and warm the first lines' audio.
  useEffect(() => {
    if (!story || !chapter) return;
    pregenerate(chapter.id);
    const lines = chapter.beats.flatMap((b) => (b.type === "dialogue" ? b.lines : b.type === "narration" ? b.text.map((t) => ({ ...t, speaker: "narrator" })) : [])).slice(0, 8);
    for (const l of lines) {
      const c = story.cast.find((x) => x.id === l.speaker);
      void prefetchAudio([fillNames(l.zh, names)], { lang: story.lang, voice: c?.voice.azureVoice ?? (l.speaker === "narrator" ? NARRATOR_VOICE : undefined), rate: voiceRate(dial, c?.voice.rate) });
    }
  }, [story, chapter?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once per chapter

  // Chapter end: pre-generate the next chapter while he reads the report.
  useEffect(() => {
    if (!story || !chapter || !chapterOver) return;
    const next = nextChapterId(story, chapter.id);
    if (next) pregenerate(next);
  }, [chapterOver, chapter?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx = useMemo<StoryCtx | null>(() => story && ({
    story,
    names,
    dial,
    showEnglish,
    fill: (s: string) => fillNames(s, names),
    voiceFor: (speaker: string) => {
      const c = story.cast.find((x) => x.id === speaker);
      if (c) return { voice: story.lang === "zh" ? c.voice.azureVoice : undefined, rate: voiceRate(dial, c.voice.rate), style: c.voice.style };
      return { voice: speaker === "narrator" && story.lang === "zh" ? NARRATOR_VOICE : undefined, rate: dial.rate };
    },
  }), [story, names, dial, showEnglish]);

  if (error) {
    // The raw error ("offline", "Failed to fetch") means nothing to him; say what happened
    // and that nothing is lost.
    const offline = (typeof navigator !== "undefined" && !navigator.onLine) || /offline|fetch|network/i.test(error);
    return (
      <Card className="space-y-2 p-4" role="alert">
        <p className="text-base font-semibold text-ink">{offline ? "This story needs a connection to open." : "This story didn't load."}</p>
        <p className="text-base text-ink-soft">{offline ? "Your place is saved. Try again when you're back online." : "Your place is saved. Try again in a moment."}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button>
          <Link href="/story" className="inline-flex min-h-12 items-center px-2 font-semibold text-accent-ink">← Story library</Link>
        </div>
      </Card>
    );
  }
  if (!story || !run || !ctx) return <div className="space-y-3" aria-busy="true" aria-label="Loading story"><div className="h-24 animate-pulse rounded-3xl bg-line" /><div className="h-40 animate-pulse rounded-3xl bg-line" /></div>;
  if (!chapter) return <Card className="p-4"><p className="text-base">This story has no playable chapters yet. Coming soon.</p><Link href="/story" className="mt-2 inline-flex min-h-11 items-center font-semibold text-accent-ink">← Story library</Link></Card>;

  const played = playedIndices(beats, run, Math.min(cur, beats.length));
  const playable = playedIndices(beats, run, beats.length).length || 1;
  const turns = getTurns(run, chapter.id);
  const nextId = nextChapterId(story, chapter.id);
  const finished = run.outcome === "complete";
  const phraseCards = rewards?.phrasePacks.find((p) => p.slug === story.slug)?.cards ?? 0;

  const changeDial = (l: DialLevel) => { setDialLevel(l); void saveDial(slug, l); };
  const toNextChapter = async () => {
    dispatch({ type: "complete_chapter", story });
    window.scrollTo({ top: 0, behavior: "smooth" });
    // A finished chapter is a session: move the learner model (Progress radar).
    refreshLearnerModelSoon();
    if (!nextId) setRewards(await grantStoryRewards(story, names));
  };

  return (
    <StoryContext.Provider value={ctx}>
      <div className="space-y-3" data-testid="story-player">
        <header className="space-y-2">
          <div className="flex items-center justify-between">
            <Link href="/story" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Stories</Link>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Difficulty">
              {(["B1", "B1+", "B2"] as const).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={dialLevel === l} onClick={() => changeDial(l)} title={DIALS[l].label}
                  className={clsx("min-h-11 min-w-11 rounded-full px-2 text-sm font-bold", dialLevel === l ? "bg-accent text-white" : "bg-paper text-ink border border-line")}>{l}</button>
              ))}
              <button type="button" aria-pressed={showEnglish} onClick={() => setShowEnglish((v) => !v)} className={clsx("min-h-11 min-w-11 rounded-full px-2 text-sm font-bold", showEnglish ? "bg-ink text-white" : "border border-line bg-paper text-ink")}>EN</button>
            </div>
          </div>
          <div>
            <div className="text-sm font-semibold text-ink-soft">{fillNames(story.title.en, names)} · Act {chapter.act}: {chapter.actTitle}</div>
            <h1 className="text-2xl font-extrabold"><span className="zh">第{chapter.number}章 {fillNames(chapter.title.zh, names)}</span></h1>
            <p className="text-base text-ink-soft">{fillNames(chapter.title.en, names)} · ~{chapter.estMinutes} min</p>
          </div>
          <ProgressBar value={chapterOver ? playable : played.length} max={playable} label="Chapter progress" />
          <div className="flex flex-wrap gap-1.5">
            {story.cast.filter((c) => c.meter && run.meters[c.id] !== undefined).slice(0, 4).map((c) => (
              <Chip key={c.id} tone="neutral" className="gap-1"><Avatar id={c.id} name={fillNames(c.name, names)} emoji={characterEmoji(c)} size="sm" /> {c.meter!.kind} {run.meters[c.id]}</Chip>
            ))}
          </div>
        </header>

        {played.length === 0 && !chapterOver && (
          <NarratorCard compact moment={chapter.number === 1 ? "story_intro" : "chapter_intro"} partnerName={names.partnerName} pinyin={dial.pinyin}
            story={{ slug: story.slug, title: story.title, tagline: story.tagline, chapterTitle: chapter.title, chapterNumber: chapter.number }} />
        )}

        <div>
          {played.map((k) => <BeatView key={beats[k]!.id} beat={beats[k]!} active={false} run={run} chapterId={chapter.id} dispatch={dispatch} onNext={() => undefined} />)}
          {!chapterOver && beats[cur] && (
            <BeatView key={`${chapter.id}:${beats[cur]!.id}`} beat={beats[cur]!} active run={run} chapterId={chapter.id} dispatch={dispatch} onNext={() => dispatch({ type: "advance", beats })} />
          )}
        </div>

        {chapterOver && !finished && (
          <section className="space-y-3" data-testid="chapter-end">
            <Card className="p-4 text-center">
              <div className="text-3xl" aria-hidden>🏁</div>
              <h2 className="text-xl font-extrabold">Chapter {chapter.number} complete</h2>
              <p className="text-base text-ink-soft">{fillNames(chapter.cliffhanger, names)}</p>
            </Card>
            <NarratorCard moment="chapter_end" partnerName={names.partnerName} pinyin={dial.pinyin}
              story={{ slug: story.slug, title: story.title, chapterTitle: chapter.title, chapterNumber: chapter.number, cliffhanger: chapter.cliffhanger }} />
            <StoryUpgradeReport key={chapter.id} turns={turns} targetPatterns={chapter.targets.patterns} lang={story.lang} />
            <Button className="w-full" size="lg" onClick={() => void toNextChapter()} data-testid="next-chapter">{nextId ? "Next chapter ▸" : "Finish the story ▸"}</Button>
          </section>
        )}

        {finished && (
          <section className="space-y-3" data-testid="story-end">
            <Card className="p-4 text-center">
              <div className="text-4xl" aria-hidden>{story.status === "complete" ? "🎉" : "🛠️"}</div>
              <h2 className="text-xl font-extrabold">{story.status === "complete" ? "Story complete!" : "You've reached the edge of the story"}</h2>
              <p className="text-base">{story.status === "complete" ? "Rewards unlocked:" : "The next chapters are still being written. Your place is saved."}</p>
              {rewards && story.status === "complete" && (
                <ul className="mt-2 space-y-1 text-base">
                  {story.rewards.phrasePack && <li>📦 Phrase pack: {story.rewards.phrasePack}{phraseCards ? ` · ${phraseCards} phrases added to your cards` : ""}</li>}
                  {story.rewards.postcard && <li>💌 Postcard: {story.rewards.postcard}</li>}
                  {story.rewards.companionUnlock && <li>🤝 New companion in Talk: {story.rewards.companionUnlock}</li>}
                </ul>
              )}
            </Card>
            {story.status === "complete" && <NarratorCard moment="story_end" partnerName={names.partnerName} story={{ slug: story.slug, title: story.title }} />}
            <div className="grid grid-cols-2 gap-2">
              <Link href="/story" className="grid min-h-12 place-items-center rounded-2xl bg-accent font-bold text-white">Library</Link>
              <Link href="/talk" className="grid min-h-12 place-items-center rounded-2xl border border-line bg-paper font-bold">Talk</Link>
            </div>
          </section>
        )}
      </div>
    </StoryContext.Provider>
  );
}
