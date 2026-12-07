/**
 * Play-time logic for the Daily 15 story step, kept pure for tests and for the runner
 * (components/session/story-step.tsx):
 *
 *  - `prepareRun` moves a run sitting at the end of a finished chapter on to the next
 *    one (the planner flagged it with advanceChapter);
 *  - `resolveSegment` turns the plan's [from, to) into the segment actually played. If
 *    the run moved since planning (he played the story from the library in between),
 *    the plan's indexes are stale, so the segment is recomputed from where he is now
 *    with the same requirements;
 *  - `resolveRef` finds a replayed beat in the story content;
 *  - `partnerLinesFrom` collects lines he could say to his partner tonight.
 */
import type { StoryRun } from "@/lib/local/db";
import type { Beat } from "@/lib/schemas";
import { evalCondition, nextChapterId, nextPlayableIndex, reduceRun } from "@/lib/story/run";
import { fillNames } from "@/lib/story/playable";
import type { PlayableChapter, PlayableStory } from "@/lib/story/types";
import { selectSegment } from "./segment";
import type { PartnerLine } from "./summary";
import type { BeatInfo, BeatRef, StoryPayload } from "./types";

export type ResolvedSegment = { chapterId: string; from: number; to: number };

export function beatInfos(chapter: Pick<PlayableChapter, "beats">, run: Pick<StoryRun, "flags" | "meters">): BeatInfo[] {
  return chapter.beats.map((b) => ({ id: b.id, type: b.type, active: evalCondition(b.requires, run) }));
}

/** Normalise the run as the story player does, and apply the plan's chapter advance. */
export function prepareRun(story: PlayableStory, run: StoryRun, p: Pick<StoryPayload, "advanceChapter" | "chapterId">): StoryRun {
  let r = run;
  if (!story.chapters.find((c) => c.id === r.chapterId)?.beats.length) {
    const first = story.chapters.find((c) => c.beats.length > 0);
    if (first) r = { ...r, chapterId: first.id, beatIndex: 0 };
  }
  if (p.advanceChapter && p.chapterId && r.chapterId !== p.chapterId && nextChapterId(story, r.chapterId) === p.chapterId) {
    r = reduceRun(r, { type: "complete_chapter", story });
  }
  return r;
}

export function resolveSegment(story: PlayableStory, run: StoryRun, p: StoryPayload): ResolvedSegment {
  const chapter = story.chapters.find((c) => c.id === run.chapterId);
  if (!chapter || run.outcome === "complete") return { chapterId: run.chapterId, from: 0, to: 0 };
  const cur = nextPlayableIndex(chapter.beats, run, run.beatIndex);
  // Replay-only steps (finished story, 5-minute speak turn) play no new beats.
  if (p.to !== null && p.to <= p.from) return { chapterId: chapter.id, from: cur, to: cur };
  if (p.chapterId === chapter.id && p.to !== null && cur === p.from) return { chapterId: chapter.id, from: p.from, to: p.to };
  const seg = selectSegment(beatInfos(chapter, run), cur, { budget: p.budget, minChallenges: p.minChallenges, minSpeaks: p.minSpeaks, allowLive: p.allowLive, includeLive: p.includeLive });
  return { chapterId: chapter.id, from: seg.from, to: seg.to };
}

export function resolveRef(story: PlayableStory, ref: BeatRef): { chapter: PlayableChapter; beat: Beat } | null {
  const chapter = story.chapters.find((c) => c.id === ref.chapterId);
  const beat = chapter?.beats.find((b) => b.id === ref.beatId);
  return chapter && beat ? { chapter, beat } : null;
}

/** Lines from the played beats he could use tonight: his own speak lines first, then key lines. */
export function partnerLinesFrom(beats: readonly Beat[], names: { partnerName?: string; learnerName?: string }): PartnerLine[] {
  const out: PartnerLine[] = [];
  for (const b of beats) {
    if (b.type === "speak" && b.modelAnswers[0]) out.push({ zh: fillNames(b.modelAnswers[0], names), en: fillNames(b.prompt.en, names), source: "speak" });
    if (b.type === "dialogue") {
      for (const l of b.lines) {
        if (!l.keyLine) continue;
        out.push({ zh: fillNames(l.zh, names), en: fillNames(l.en, names), source: l.speaker === "you" ? "speak" : "story" });
      }
    }
  }
  return out.slice(0, 12);
}
