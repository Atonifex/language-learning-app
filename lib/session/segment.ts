/**
 * Story segment selection for the Daily 15's story step (spec 6.2: "a scene with at
 * least 2 embedded challenges and at least 1 speaking turn").
 *
 * Pure and deterministic, used twice: by the planner when it has the chapter's beats,
 * and by the runner at play time when the plan couldn't know them (offline planning,
 * or the run moved since the plan was made).
 *
 * What counts:
 *  - challenge: a mini-game beat, or a choice beat (options are written in Chinese, so
 *    choosing is a comprehension check), or a live scene;
 *  - speaking turn: a speak beat or a live scene (he talks for minutes there).
 * Beats whose `requires` condition fails right now are skipped by the player, so they
 * cost nothing and count for nothing here.
 */
import type { BeatType } from "@/lib/schemas";
import type { BeatInfo } from "./types";

/** Rough minutes per beat type, from playing the authored chapters (6 to 8 min each). */
export const BEAT_MINUTES: Record<BeatType, number> = {
  narration: 0.4,
  dialogue: 0.5,
  choice: 0.5,
  speak: 1,
  challenge: 1.5,
  live_scene: 3,
  primer_tale: 2,
  generated: 0.6,
  cliffhanger: 0.3,
};

const CHALLENGE: ReadonlySet<BeatType> = new Set(["challenge", "choice", "live_scene"]);
const SPEAK: ReadonlySet<BeatType> = new Set(["speak", "live_scene"]);
/** Beats that only need reading/listening: safe to tack onto the end of a segment. */
const PASSIVE: ReadonlySet<BeatType> = new Set(["narration", "dialogue", "generated", "cliffhanger"]);

export type SegmentOptions = {
  /** Minutes available for the story. */
  budget: number;
  minChallenges: number;
  minSpeaks: number;
  /** False (low mood): stop before any live scene. */
  allowLive: boolean;
  /** True (great mood): extend through the next live scene if one is close. */
  includeLive?: boolean;
};

export type Segment = {
  from: number;
  /** Exclusive end index. from === to means an empty segment. */
  to: number;
  challenges: number;
  speaks: number;
  live: number;
  minutes: number;
  satisfied: boolean;
  /** The segment runs to the end of the chapter (the cliffhanger plays). */
  endsChapter: boolean;
};

export function isChallenge(t: BeatType): boolean {
  return CHALLENGE.has(t);
}
export function isSpeak(t: BeatType): boolean {
  return SPEAK.has(t);
}

function tally(beats: readonly BeatInfo[], from: number, to: number) {
  let challenges = 0, speaks = 0, live = 0, minutes = 0;
  for (let i = from; i < to; i++) {
    const b = beats[i]!;
    if (!b.active) continue;
    minutes += BEAT_MINUTES[b.type];
    if (CHALLENGE.has(b.type)) challenges++;
    if (SPEAK.has(b.type)) speaks++;
    if (b.type === "live_scene") live++;
  }
  return { challenges, speaks, live, minutes: Math.round(minutes * 10) / 10 };
}

/**
 * Pick [from, to) starting at `start`:
 *  1. add beats until the requirements are met (or the time runs out, or a live scene
 *     blocks a low-energy day);
 *  2. then finish on a natural pause: keep the passive beats that follow, and if the
 *     rest of the chapter fits in roughly the remaining time, play it to the
 *     cliffhanger rather than leave a two-line stub for tomorrow;
 *  3. great mood: reach through to the next live scene when it's close.
 */
export function selectSegment(beats: readonly BeatInfo[], start: number, o: SegmentOptions): Segment {
  const n = beats.length;
  // Skip leading beats whose condition fails (the player skips them too).
  let from = Math.max(0, Math.min(start, n));
  while (from < n && !beats[from]!.active) from++;
  const hardCap = o.budget * 1.3; // a little over is fine; a lot over breaks "respect the 15 minutes"
  const met = (t: ReturnType<typeof tally>) => t.challenges >= o.minChallenges && t.speaks >= o.minSpeaks;

  let to = from;
  // 1. Reach the requirements.
  while (to < n) {
    const b = beats[to]!;
    if (b.active && b.type === "live_scene" && !o.allowLive) break;
    const t = tally(beats, from, to);
    if (met(t) && t.minutes >= o.budget * 0.5) break;
    if (to > from && t.minutes + (b.active ? BEAT_MINUTES[b.type] : 0) > hardCap) break;
    to++;
  }
  const blockedByLive = (i: number) => !o.allowLive && i < n && beats[i]!.active && beats[i]!.type === "live_scene";

  // 2a. If the rest of the chapter fits, finish it (ends on the cliffhanger).
  const rest = tally(beats, to, n);
  const now = tally(beats, from, to);
  const restHasLive = rest.live > 0;
  if (met(now) && to < n && now.minutes + rest.minutes <= hardCap && (o.allowLive || !restHasLive)) {
    to = n;
  } else {
    // 2b. Trailing passive beats (the end of a conversation) up to the budget.
    while (to < n && !blockedByLive(to)) {
      const b = beats[to]!;
      if (b.active && !PASSIVE.has(b.type)) break;
      if (tally(beats, from, to).minutes + (b.active ? BEAT_MINUTES[b.type] : 0) > hardCap) break;
      to++;
    }
  }

  // 3. Great mood: a live scene within a couple of beats is worth the extra minutes.
  if (o.includeLive && o.allowLive && to < n) {
    for (let j = to; j < Math.min(n, to + 3); j++) {
      const b = beats[j]!;
      if (b.active && b.type === "live_scene") {
        if (tally(beats, from, j + 1).minutes <= o.budget * 1.6) to = j + 1;
        break;
      }
    }
  }

  const t = tally(beats, from, to);
  return { from, to, ...t, satisfied: met(t), endsChapter: to >= n && n > 0 };
}
