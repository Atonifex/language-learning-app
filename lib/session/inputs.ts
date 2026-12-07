/**
 * Gathers the planner's input from the phone (IndexedDB) plus the current story's
 * content, so `planSession` itself can stay pure.
 *
 * Story choice: the most recently played run that isn't finished (Life Hook rehearsals
 * excluded: they're one-offs, not "his story"); if every run is finished, the latest
 * one (the planner then replays from it); with no run at all, Meet the Family chapter 1.
 * Story content comes from the API (cached by the service worker); if it can't load in
 * time the plan still starts and the runner resolves the segment at play time.
 */
import { db, type StoryRun } from "@/lib/local/db";
import { getLearnerModel } from "@/lib/local/profile";
import { topWeakPoints } from "@/lib/feedback/error-log";
import { getDueCount } from "@/lib/srs/queue";
import { evalCondition, newRun, nextChapterId, nextPlayableIndex } from "@/lib/story/run";
import { fetchStory } from "@/lib/story/client";
import type { PlayableStory } from "@/lib/story/types";
import type { Mood } from "@/lib/schemas";
import { DEFAULT_STORY } from "./planner";
import { studyDay } from "./store";
import type { BeatRef, PlannerInput, StoryPosition } from "./types";

/** Built-in or remix story runs count as "his story"; Life Hook rehearsals don't. */
export function isMainStory(slug: string): boolean {
  return !slug.startsWith("lifehook-");
}

/** The run the Daily 15 continues: latest unfinished, else latest finished, else none. */
export function currentRun(runs: StoryRun[]): StoryRun | undefined {
  const main = runs.filter((r) => isMainStory(r.storySlug)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return main.find((r) => r.outcome !== "complete") ?? main[0];
}

/** Flatten a story + run into the planner's StoryPosition (pure). */
export function positionFrom(story: PlayableStory, saved?: StoryRun): StoryPosition {
  let run = saved ?? newRun(story);
  // Skeleton chapters have no beats yet: start at the first one that does (as the player does).
  if (!story.chapters.find((c) => c.id === run.chapterId)?.beats.length) {
    const first = story.chapters.find((c) => c.beats.length > 0);
    if (first) run = { ...run, chapterId: first.id, beatIndex: 0 };
  }
  let chapter = story.chapters.find((c) => c.id === run.chapterId) ?? story.chapters[0]!;
  let beatIndex = nextPlayableIndex(chapter.beats, run, run.beatIndex);
  let complete = run.outcome === "complete";
  let advanceChapter = false;
  if (!complete && beatIndex >= chapter.beats.length) {
    // The chapter's last beat was played but "Next chapter" was never tapped.
    const next = nextChapterId(story, chapter.id);
    if (next) {
      chapter = story.chapters.find((c) => c.id === next)!;
      beatIndex = nextPlayableIndex(chapter.beats, run, 0);
      advanceChapter = true;
    } else {
      complete = true;
    }
  }
  // Replays: challenge + speak beats he has already met (completed chapters, and this chapter so far).
  const replay: BeatRef[] = [];
  for (const c of story.chapters) {
    const played = run.completedChapters.includes(c.id) || complete;
    const upTo = c.id === chapter.id && !played ? beatIndex : played ? c.beats.length : 0;
    c.beats.slice(0, upTo).forEach((b) => {
      if (!evalCondition(b.requires, run)) return;
      if (b.type === "challenge") replay.push({ chapterId: c.id, beatId: b.id, type: "challenge", game: b.game });
      if (b.type === "speak") replay.push({ chapterId: c.id, beatId: b.id, type: "speak" });
    });
  }
  return {
    slug: story.slug,
    title: story.title,
    started: !!saved,
    complete,
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    beatIndex,
    advanceChapter: advanceChapter || undefined,
    beats: chapter.beats.map((b) => ({ id: b.id, type: b.type, active: evalCondition(b.requires, run) })),
    replay,
  };
}

/** Resolve within `ms` or give up with undefined (never blocks the start button for long). */
function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p.catch(() => undefined), new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);
}

/** Recent accent drill ids from attempt refs ("accent:<drill>:<item>"), newest first. */
async function recentDrills(): Promise<string[]> {
  const rows = await db().attempts.where("context").equals("drill").reverse().sortBy("createdAt");
  const ids: string[] = [];
  for (const a of rows.slice(0, 30)) {
    const m = /^accent:([^:]+):/.exec(a.ref ?? "");
    if (m && !ids.includes(m[1]!)) ids.push(m[1]!);
  }
  return ids;
}

export async function gatherPlannerInputs(o: { id: string; minutes: number; mood: Mood; now?: Date }): Promise<PlannerInput> {
  const now = o.now ?? new Date();
  const [due, weak, learner, runs, drills] = await Promise.all([
    getDueCount(now),
    topWeakPoints(8),
    getLearnerModel(),
    db().storyRuns.toArray(),
    recentDrills().catch(() => []),
  ]);
  const run = currentRun(runs);
  const story = await within(fetchStory(run?.storySlug ?? DEFAULT_STORY), 4000);
  return {
    id: o.id,
    date: studyDay(now),
    now: now.toISOString(),
    minutes: o.minutes,
    mood: o.mood,
    cards: { due: due.due, fresh: due.fresh },
    weakPoints: weak,
    learnerWeakPoints: learner.weakPoints,
    recentDrillIds: drills,
    story: story ? positionFrom(story, run) : null,
  };
}
