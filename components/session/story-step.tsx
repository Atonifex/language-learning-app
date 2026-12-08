"use client";
/**
 * Step 2, the story beat: plays a segment of the current chapter with the M3 beat
 * components (BeatView inside StoryContext, the same ones the chapter player uses),
 * then any replayed challenge / speak beats (the fallback when the segment is thin),
 * then the great-mood stretch challenge.
 *
 * Resume works on two levels: the story run itself is saved after every beat (exactly
 * as in the story player, through the M3 reducer and run store), and the step state
 * records the resolved segment, the phase and the replay index. Ivan's lines are
 * copied into the step state as he says them, so the Upgrade Report step can use them
 * even after a reload.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StoryRun } from "@/lib/local/db";
import { getProfile } from "@/lib/local/profile";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { BeatView } from "@/components/story/beats";
import { StoryContext, type StoryCtx } from "@/components/story/story-context";
import { DIALS, defaultDial, voiceRate } from "@/lib/story/difficulty";
import { fetchStory } from "@/lib/story/client";
import { fillNames } from "@/lib/story/playable";
import { newRun, nextPlayableIndex, playedIndices, reduceRun, type RunAction } from "@/lib/story/run";
import { getDial, grantStoryRewards, loadRun, saveRun } from "@/lib/story/run-store";
import type { DialLevel, PlayableStory, Turn } from "@/lib/story/types";
import { partnerLinesFrom, prepareRun, resolveRef, resolveSegment, type ResolvedSegment } from "@/lib/session/story-step";
import { StoryPayload, type BeatRef } from "@/lib/session/types";
import type { PartnerLine } from "@/lib/session/summary";
import type { StepProps } from "./types";

const NARRATOR_VOICE = "zh-CN-YunyeNeural";

export type StoryStepState = {
  segment: ResolvedSegment;
  phase: "segment" | "extras" | "end";
  extraIndex: number;
  turns: Turn[];
  lines: PartnerLine[];
  chapterEnded: boolean;
  cliffhanger: string;
  nextChapter: string;
};

function makeCtx(story: PlayableStory, names: StoryCtx["names"], level: DialLevel): StoryCtx {
  const dial = DIALS[level];
  return {
    story, names, dial, showEnglish: false,
    fill: (s) => fillNames(s, names),
    voiceFor: (speaker) => {
      const c = story.cast.find((x) => x.id === speaker);
      if (c) return { voice: story.lang === "zh" ? c.voice.azureVoice : undefined, rate: voiceRate(dial, c.voice.rate), style: c.voice.style };
      return { voice: speaker === "narrator" && story.lang === "zh" ? NARRATOR_VOICE : undefined, rate: dial.rate };
    },
  };
}

export function StoryStep({ step, state, save, done }: StepProps<StoryStepState>) {
  const payload = useMemo(() => StoryPayload.parse(step.payload), [step.payload]);
  const [story, setStory] = useState<PlayableStory | null>(null);
  const [run, setRun] = useState<StoryRun | null>(null);
  const [names, setNames] = useState({ partnerName: "小雨", learnerName: "Ivan" });
  const [level, setLevel] = useState<DialLevel>("B1+");
  const [error, setError] = useState<string | null>(null);
  const runRef = useRef<StoryRun | null>(null);
  const hadSegment = useRef(!!state.segment); // resumed: keep the segment saved before the reload

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [s, saved, profile] = await Promise.all([fetchStory(payload.slug), loadRun(payload.slug), getProfile()]);
        if (!alive) return;
        const r0 = saved ?? newRun(s);
        const r = prepareRun(s, r0, payload);
        if (r !== r0 || !saved) await saveRun(r);
        runRef.current = r;
        setNames({ partnerName: profile.partnerName || "小雨", learnerName: profile.displayName || "Ivan" });
        setLevel(payload.dial ?? (await getDial(s.slug, defaultDial(s.level))));
        if (!hadSegment.current) {
          const seg = resolveSegment(s, r, payload);
          // Replay-only steps (finished story, 5-minute speak turn) go straight to the replays.
          const phase = seg.to > seg.from ? "segment" : payload.extras.length || payload.stretch ? "extras" : "end";
          save({ segment: seg, phase, extraIndex: 0, turns: [], lines: [] });
        }
        setStory(s);
        setRun(r);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Couldn't load the story.");
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- load once per step mount

  /** Story run changes go through the M3 reducer and are saved after every action, as in the player. */
  const dispatch = useCallback((a: RunAction) => {
    const cur = runRef.current;
    if (!cur) return;
    const next = reduceRun(cur, a);
    runRef.current = next;
    setRun(next);
    void saveRun(next);
    if (a.type === "turn") { const t = a.turn; save((prev) => ({ turns: [...(prev.turns ?? []), t].slice(-30) })); }
  }, [save]);

  /** Replayed beats play on a scratch copy: they must not move the story or re-apply its effects. */
  const scratchDispatch = useCallback((a: RunAction) => {
    if (a.type === "turn") { const t = a.turn; save((prev) => ({ turns: [...(prev.turns ?? []), t].slice(-30) })); }
  }, [save]);

  const ctx = useMemo(() => (story ? makeCtx(story, names, level) : null), [story, names, level]);
  const stretchCtx = useMemo(() => (story ? makeCtx(story, names, "B2") : null), [story, names]);

  if (error) {
    return (
      <Card className="space-y-3">
        <p className="text-base text-bad">{error}</p>
        <Button className="w-full" onClick={() => done({ error: true })}>Skip the story today ▸</Button>
      </Card>
    );
  }
  const seg = state.segment;
  if (!story || !run || !ctx || !stretchCtx || !seg) return <div className="space-y-2" aria-busy="true" aria-label="Loading the story"><div className="h-24 animate-pulse rounded-3xl bg-line" /><div className="h-40 animate-pulse rounded-3xl bg-line" /></div>;

  const chapter = story.chapters.find((c) => c.id === seg.chapterId);
  const beats = chapter?.beats ?? [];
  const extras: (BeatRef & { stretch?: boolean })[] = [...payload.extras, ...(payload.stretch ? [{ ...payload.stretch, stretch: true }] : [])];
  const phase = state.phase ?? "segment";

  // ---- segment phase --------------------------------------------------------------
  const inSegment = phase === "segment" && chapter && run.chapterId === seg.chapterId;
  const cur = inSegment ? nextPlayableIndex(beats, run, run.beatIndex) : seg.to;
  const segmentOver = phase === "segment" && (!inSegment || cur >= seg.to);

  const finishSegment = () => {
    const played = beats.slice(seg.from, seg.to);
    const lines = partnerLinesFrom(played, names);
    const ended = seg.to > seg.from && seg.to >= beats.length && run.chapterId === seg.chapterId;
    let cliff = "";
    let next = "";
    if (ended && chapter) {
      cliff = fillNames(chapter.cliffhanger, names);
      dispatch({ type: "complete_chapter", story }); // tomorrow starts the next chapter
      const n = story.chapters[story.chapters.indexOf(chapter) + 1];
      if (n) next = `第${n.number}章 ${fillNames(n.title.zh, names)} · ${fillNames(n.title.en, names)}`;
      // The story's last chapter ended inside the Daily 15: grant the finishing rewards
      // here too (postcard, companion, phrase-pack cards), as the chapter player does.
      else if (story.status === "complete") void grantStoryRewards(story, names).catch(() => undefined);
    }
    save({ phase: extras.length ? "extras" : "end", lines, chapterEnded: ended, cliffhanger: cliff, nextChapter: next });
  };

  const extraIndex = state.extraIndex ?? 0;
  const extra = phase === "extras" ? extras[extraIndex] : undefined;
  const resolved = extra ? resolveRef(story, extra) : null;
  const nextExtra = () => {
    const i = extraIndex + 1;
    save(i >= extras.length ? { extraIndex: i, phase: "end" } : { extraIndex: i });
  };

  return (
    <StoryContext.Provider value={ctx}>
      <div className="space-y-3" data-testid="story-step">
        {payload.note && phase === "segment" && <p className="rounded-2xl bg-accent-tint p-3 text-base text-accent-ink">{payload.note}</p>}

        {phase === "segment" && chapter && (
          <>
            <p className="text-sm font-semibold text-ink-soft">{fillNames(story.title.en, names)} · <span className="zh">第{chapter.number}章 {fillNames(chapter.title.zh, names)}</span></p>
            <div>
              {inSegment && playedIndices(beats, run, Math.min(cur, seg.to)).filter((k) => k >= seg.from).map((k) => (
                <BeatView key={beats[k]!.id} beat={beats[k]!} active={false} run={run} chapterId={chapter.id} dispatch={dispatch} onNext={() => undefined} />
              ))}
              {inSegment && !segmentOver && beats[cur] && (
                <BeatView key={`${chapter.id}:${beats[cur]!.id}`} beat={beats[cur]!} active run={run} chapterId={chapter.id} dispatch={dispatch} onNext={() => dispatch({ type: "advance", beats })} />
              )}
            </div>
            {segmentOver && <Button className="w-full" size="lg" onClick={finishSegment} data-testid="segment-done">{extras.length ? "On to the challenge ▸" : "Scene done ▸"}</Button>}
          </>
        )}

        {phase === "extras" && extra && (
          <section className="space-y-2" key={`${extra.chapterId}/${extra.beatId}/${extraIndex}`}>
            <Chip tone={extra.stretch ? "gold" : "blue"}>{extra.stretch ? "🔥 Stretch challenge · native dial" : extra.type === "speak" ? "🎤 Say it again" : "🎮 Replay challenge"}</Chip>
            {resolved ? (
              <StoryContext.Provider value={extra.stretch ? stretchCtx : ctx}>
                <BeatView beat={resolved.beat} active run={{ ...run, choices: {}, generated: {} }} chapterId={resolved.chapter.id} dispatch={scratchDispatch} onNext={nextExtra} />
              </StoryContext.Provider>
            ) : (
              <Button className="w-full" onClick={nextExtra}>Continue ▸</Button>
            )}
          </section>
        )}

        {phase === "end" && (
          <section className="space-y-3" data-testid="story-step-end">
            {state.chapterEnded && state.cliffhanger ? (
              <Card className="space-y-1 border-2 border-gold/40 bg-gold-tint p-4 text-ink">
                <div className="text-sm font-bold uppercase text-gold">Chapter complete</div>
                <p className="text-base">{state.cliffhanger}</p>
                {state.nextChapter && <p className="text-sm font-semibold">Next: <span className="zh">{state.nextChapter}</span></p>}
              </Card>
            ) : (
              <Card className="p-4"><p className="text-base">Scene done. You spoke {state.turns?.length ?? 0} line{state.turns?.length === 1 ? "" : "s"}; the Upgrade Report is next.</p></Card>
            )}
            <Button className="w-full" size="lg" onClick={() => done({ turnCount: state.turns?.length ?? 0 })} data-testid="story-step-next">Continue ▸</Button>
          </section>
        )}
      </div>
    </StoryContext.Provider>
  );
}
