/**
 * Story run state: a pure reducer plus helpers for conditions and navigation.
 *
 * The run is what makes "resume exactly where you stopped" work: the player saves it
 * to IndexedDB after every beat (lib/story/run-store.ts), and on reopen it renders
 * the same chapter at the same beat with the same meters and flags.
 *
 * Kept pure (no IndexedDB, no React) so the branching logic is unit-tested in
 * isolation: Effects (meter deltas, flags) are applied here, `requires` Conditions are
 * evaluated here, and beats whose conditions fail are skipped here.
 */
import type { StoryRun } from "@/lib/local/db";
import type { Beat, Condition, Effects } from "@/lib/schemas";
import type { PlayableStory, Turn } from "./types";

/** Meters are 0-100; a character without an authored start begins neutral. */
export const DEFAULT_METER = 50;

export function clampMeter(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function runIdFor(slug: string): string {
  return `run:${slug}`;
}

/** Fresh run at the first chapter, meters seeded from the cast's authored starts. */
export function newRun(story: Pick<PlayableStory, "slug" | "cast" | "chapters">, now = new Date().toISOString()): StoryRun {
  const meters: Record<string, number> = {};
  for (const c of story.cast) if (c.meter) meters[c.id] = clampMeter(c.meter.start);
  return {
    id: runIdFor(story.slug),
    storySlug: story.slug,
    chapterId: story.chapters[0]?.id ?? "",
    beatIndex: 0,
    choices: {},
    flags: {},
    meters,
    generated: {},
    completedChapters: [],
    startedAt: now,
    updatedAt: now,
  };
}

/** Apply a choice's / scene's / game's effects. Unknown characters start at DEFAULT_METER. */
export function applyEffects(run: StoryRun, effects: Effects | undefined): StoryRun {
  if (!effects) return run;
  const meters = { ...run.meters };
  for (const [id, delta] of Object.entries(effects.meters ?? {})) {
    meters[id] = clampMeter((meters[id] ?? DEFAULT_METER) + delta);
  }
  const flags = { ...run.flags, ...(effects.flags ?? {}) };
  return { ...run, meters, flags };
}

/**
 * Does the run satisfy a condition? A flag required to be `false` also matches a flag
 * that was never set, because authors write `{ "drank": false }` meaning "didn't drink".
 */
export function evalCondition(cond: Condition | undefined, run: Pick<StoryRun, "flags" | "meters">): boolean {
  if (!cond) return true;
  for (const [k, want] of Object.entries(cond.flags ?? {})) {
    const have = run.flags[k];
    if (want === false ? have !== undefined && have !== false : have !== want) return false;
  }
  for (const [id, min] of Object.entries(cond.meterMin ?? {})) if ((run.meters[id] ?? DEFAULT_METER) < min) return false;
  for (const [id, max] of Object.entries(cond.meterMax ?? {})) if ((run.meters[id] ?? DEFAULT_METER) > max) return false;
  return true;
}

/** First beat index ≥ from whose `requires` passes; beats.length means "chapter over". */
export function nextPlayableIndex(beats: readonly Beat[], run: Pick<StoryRun, "flags" | "meters">, from: number): number {
  let i = Math.max(0, from);
  while (i < beats.length && !evalCondition(beats[i]!.requires, run)) i++;
  return i;
}

/** Indices of the beats Ivan has already passed in this chapter (for the read-back transcript). */
export function playedIndices(beats: readonly Beat[], run: Pick<StoryRun, "flags" | "meters">, upTo: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.min(upTo, beats.length); i++) if (evalCondition(beats[i]!.requires, run)) out.push(i);
  return out;
}

export function chapterIndex(story: Pick<PlayableStory, "chapters">, chapterId: string): number {
  return story.chapters.findIndex((c) => c.id === chapterId);
}

/** Next chapter that has beats; skeleton chapters with no beats are not playable yet. */
export function nextChapterId(story: Pick<PlayableStory, "chapters">, chapterId: string): string | null {
  const i = chapterIndex(story, chapterId);
  for (let j = i + 1; j < story.chapters.length; j++) if (story.chapters[j]!.beats.length > 0) return story.chapters[j]!.id;
  return null;
}

// ---- turns live in run.generated under a prefixed key --------------------------
// StoryRun is a shared schema (lib/local/db.ts) with a free-form `generated` map; we
// keep Ivan's chapter turns there so the Upgrade Report survives a reload mid-chapter.
const TURNS = "turns:";

export function getTurns(run: StoryRun, chapterId = run.chapterId): Turn[] {
  const v = run.generated[TURNS + chapterId];
  return Array.isArray(v) ? (v as Turn[]) : [];
}

export type RunAction =
  | { type: "advance"; beats: readonly Beat[] }
  | { type: "choose"; beatId: string; optionId: string; effects?: Effects }
  | { type: "effects"; effects?: Effects }
  | { type: "turn"; turn: Turn }
  | { type: "cache_generated"; beatId: string; content: unknown }
  | { type: "complete_chapter"; story: Pick<PlayableStory, "chapters"> }
  | { type: "goto_chapter"; chapterId: string };

/**
 * The single place run state changes. Every action returns a new object (never
 * mutates), so React state, the IndexedDB copy and tests all agree.
 */
export function reduceRun(run: StoryRun, action: RunAction, now = new Date().toISOString()): StoryRun {
  const touch = (r: StoryRun): StoryRun => ({ ...r, updatedAt: now });
  switch (action.type) {
    case "advance":
      return touch({ ...run, beatIndex: nextPlayableIndex(action.beats, run, run.beatIndex + 1) });
    case "choose":
      return touch(applyEffects({ ...run, choices: { ...run.choices, [action.beatId]: action.optionId } }, action.effects));
    case "effects":
      return touch(applyEffects(run, action.effects));
    case "turn": {
      const key = TURNS + run.chapterId;
      const turns = [...getTurns(run), action.turn].slice(-40);
      return touch({ ...run, generated: { ...run.generated, [key]: turns } });
    }
    case "cache_generated":
      return touch({ ...run, generated: { ...run.generated, [action.beatId]: action.content } });
    case "complete_chapter": {
      const done = run.completedChapters.includes(run.chapterId) ? run.completedChapters : [...run.completedChapters, run.chapterId];
      const next = nextChapterId(action.story, run.chapterId);
      if (!next) return touch({ ...run, completedChapters: done, outcome: "complete", beatIndex: 0 });
      return touch({ ...run, completedChapters: done, chapterId: next, beatIndex: 0 });
    }
    case "goto_chapter":
      return touch({ ...run, chapterId: action.chapterId, beatIndex: 0, outcome: undefined });
  }
}

/** Progress 0..1 across playable chapters, for the library cards. */
export function storyProgress(run: StoryRun | undefined, story: Pick<PlayableStory, "chapters"> | { chapterCount: number }): number {
  if (!run) return 0;
  const total = "chapters" in story ? story.chapters.length : story.chapterCount;
  if (total === 0) return 0;
  if (run.outcome === "complete") return 1;
  return Math.min(1, run.completedChapters.length / total);
}
