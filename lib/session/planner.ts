/**
 * The Daily 15 planner (spec 6.2). Pure: same input → same SessionPlan, so every
 * branch is unit-tested and a plan can be rebuilt and compared.
 *
 * Default 15 minutes:
 *   1. Warm-up review   4 min  due cards, mixed types
 *   2. Story beat       7 min  ≥ 2 challenges and ≥ 1 speaking turn (lib/session/segment)
 *   3. Upgrade Report   2 min  top 3 fixes over today's lines; say each aloud once
 *   4. Accent drill     2 min  targeted from the error log (lib/accent/pick)
 *
 * Other shapes:
 *   5 min   review + one speak turn (if his top weakness is grammar and a speak beat
 *           can be replayed) or a micro-drill (otherwise)
 *   10 min  review 3, story 4 (≥ 1 challenge + 1 speak), report 1.5, accent 1.5
 *   20 min  review 6, story 9, report 3, accent 2
 * Mood (spec: "adapts to progress and mood"):
 *   low    one tier shorter, a minute moved from story to review, gentle dial (B1),
 *          no live scene, relaxed story requirements, 3 drill items
 *   great  a live scene if one is next, plus a stretch challenge after the segment
 * Empty states:
 *   no cards due      the review minutes go to the story
 *   no story started  meet-the-family chapter 1 (the loader passes its position)
 *   story finished    replay a challenge + a speak beat from it (the fallback)
 *   no story content  the runner resolves the default story at play time
 */
import { pickAccentDrill, toTarget } from "@/lib/accent/pick";
import type { Mood, SessionPlan, SessionStep } from "@/lib/schemas";
import { selectSegment, type Segment } from "./segment";
import { MINUTE_OPTIONS, type AccentPayload, type BeatRef, type PlannerInput, type ReportPayload, type SessionMinutes, type StoryPayload, type StoryPosition, type WarmupPayload } from "./types";

export const DEFAULT_STORY = "meet-the-family";

type Alloc = { review: number; story: number; report: number; accent: number };

/** Minutes per step for each tier (before empty-state and mood adjustments). */
export const ALLOC: Record<SessionMinutes, Alloc> = {
  5: { review: 3, story: 0, report: 0, accent: 2 },
  10: { review: 3, story: 4, report: 1.5, accent: 1.5 },
  15: { review: 4, story: 7, report: 2, accent: 2 },
  20: { review: 6, story: 9, report: 3, accent: 2 },
};

/** Games that make a good stretch: production-heavy, B2 structures, real-time pressure. */
const STRETCH_GAMES = ["upgrade_it", "debate_corner", "toast_master", "sentence_forge", "timed_talk", "retell", "haggle", "phone_call"];

/** Nearest offered tier at or below the request (anything above 20 plays 20). */
export function toTier(minutes: number): SessionMinutes {
  let tier: SessionMinutes = 5;
  for (const m of MINUTE_OPTIONS) if (minutes >= m) tier = m;
  return tier;
}

function stepDown(t: SessionMinutes): SessionMinutes {
  return t === 20 ? 15 : t === 15 ? 10 : 5;
}

/** FNV-1a: a stable pick from a list for a given day (replays vary day to day). */
function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
function pick<T>(xs: readonly T[], seed: string): T | undefined {
  return xs.length ? xs[hash(seed) % xs.length] : undefined;
}

/** Replays that cover what a thin segment is missing (the "side quest / arcade + speak" fallback). */
function fallbackExtras(story: StoryPosition, seg: Pick<Segment, "challenges" | "speaks">, need: { challenges: number; speaks: number }, seed: string): BeatRef[] {
  const out: BeatRef[] = [];
  const games = story.replay.filter((r) => r.type === "challenge");
  const speaks = story.replay.filter((r) => r.type === "speak");
  const take = (pool: BeatRef[], n: number, tag: string) => {
    const left = pool.filter((r) => !out.some((o) => o.beatId === r.beatId && o.chapterId === r.chapterId));
    for (let k = 0; k < n && left.length; k++) {
      const i = hash(`${seed}|${tag}|${k}`) % left.length;
      out.push(left.splice(i, 1)[0]!);
    }
  };
  take(games, Math.max(0, need.challenges - seg.challenges), "game");
  take(speaks, Math.max(0, need.speaks - seg.speaks), "speak");
  return out;
}

function storyTitle(story: StoryPosition | null, seg: Segment | null, replayOnly: boolean): string {
  if (!story) return "Story: chapter 1";
  if (replayOnly) return `Replay: ${story.title.en}`;
  const ch = `Ch ${story.chapterNumber} · ${story.chapterTitle.zh}`;
  return seg?.endsChapter ? `${ch} (to the end)` : ch;
}

export function planSession(input: PlannerInput): SessionPlan {
  const mood: Mood = input.mood;
  const tier = toTier(input.minutes);
  const effective = mood === "low" ? stepDown(tier) : tier;
  const a: Alloc = { ...ALLOC[effective] };
  const hasCards = input.cards.due + input.cards.fresh > 0;
  const story = input.story;
  const seed = `${input.date}|${story?.slug ?? DEFAULT_STORY}|${story?.chapterId ?? ""}|${story?.beatIndex ?? 0}`;
  const gentle = mood === "low";

  // Story requirements by tier and mood.
  const need = effective >= 15 && !gentle ? { challenges: 2, speaks: 1 } : { challenges: 1, speaks: 1 };

  // ---- empty-state reallocation ---------------------------------------------------
  if (effective === 5) {
    if (!hasCards) { a.story += a.review; a.review = 0; }
  } else {
    if (!hasCards) { a.story += a.review; a.review = 0; }
    // Low energy: more review (familiar, low-stakes) and less new story.
    if (gentle && hasCards && a.story >= 2) { a.story -= 1; a.review += 1; }
  }

  // ---- story segment ---------------------------------------------------------------
  let storyPayload: StoryPayload | null = null;
  let seg: Segment | null = null;
  let replayOnly = false;
  // 5-minute sessions: one speak turn instead of the drill when his top weakness is
  // grammar/word choice (not a sound) and there's a speak beat he's already met.
  const topIsAccent = (() => {
    const top = input.weakPoints[0]?.key ?? input.learnerWeakPoints[0];
    return top ? toTarget(top) !== null : true;
  })();
  const speakReplay = story?.replay.filter((r) => r.type === "speak") ?? [];
  const fiveMinSpeak = effective === 5 && hasCards && !topIsAccent && speakReplay.length > 0;

  if (fiveMinSpeak && story) {
    const ref = pick(speakReplay, `${seed}|five`)!;
    storyPayload = {
      slug: story.slug, chapterId: story.chapterId, from: story.beatIndex, to: story.beatIndex, advanceChapter: false,
      allowLive: false, includeLive: false, minChallenges: 0, minSpeaks: 1, budget: 2, extras: [ref],
      note: "One line to say out loud, from a scene you've played.",
    };
    replayOnly = true;
    a.story = 2;
    a.accent = 0;
  } else if (a.story > 0) {
    const segOpts = { budget: a.story, minChallenges: need.challenges, minSpeaks: need.speaks, allowLive: !gentle, includeLive: mood === "great" };
    if (!story) {
      // No content when planning (offline first run): the runner picks the segment of
      // chapter 1 with these same options once the story loads.
      storyPayload = { slug: DEFAULT_STORY, chapterId: null, from: 0, to: null, advanceChapter: false, ...segOpts, extras: [], dial: gentle ? "B1" : undefined, note: "Chapter 1 of Meet the Family." };
    } else if (story.complete) {
      const extras = fallbackExtras(story, { challenges: 0, speaks: 0 }, need, seed);
      if (extras.length) {
        replayOnly = true;
        storyPayload = { slug: story.slug, chapterId: story.chapterId, from: 0, to: 0, advanceChapter: false, ...segOpts, extras, dial: gentle ? "B1" : undefined, note: `You've finished ${story.title.en}. Replay a challenge and a line while the next story waits.` };
      }
    } else {
      seg = selectSegment(story.beats, story.beatIndex, segOpts);
      const extras = seg.satisfied ? [] : fallbackExtras(story, seg, need, seed);
      if (seg.to > seg.from || extras.length) {
        replayOnly = seg.to <= seg.from;
        storyPayload = {
          slug: story.slug, chapterId: story.chapterId, from: seg.from, to: seg.to, advanceChapter: !!story.advanceChapter,
          ...segOpts, extras, dial: gentle ? "B1" : undefined,
          note: !story.started ? "Your first chapter: meet the family." : extras.length ? "The rest of this chapter is short, so a replayed challenge tops it up." : undefined,
        };
      }
    }
    // Great mood: a stretch challenge (a harder game he's met before) after the segment.
    if (storyPayload && mood === "great" && story) {
      const used = new Set(storyPayload.extras.map((e) => `${e.chapterId}/${e.beatId}`));
      const pool = story.replay.filter((r) => r.type === "challenge" && !used.has(`${r.chapterId}/${r.beatId}`));
      const hard = pool.filter((r) => r.game && STRETCH_GAMES.includes(r.game));
      const s = pick(hard.length ? hard : pool, `${seed}|stretch`);
      if (s) storyPayload.stretch = s;
    }
    if (!storyPayload) {
      // Nothing playable: give the story minutes to cards, or to the drill.
      if (hasCards) a.review += a.story; else a.accent += a.story;
      a.story = 0;
    }
  }

  // No story and no cards → nothing to report on; the drill takes the time.
  if (!storyPayload && !hasCards) { a.accent += a.report; a.report = 0; }

  // ---- accent micro-drill --------------------------------------------------------------
  const drillItems = gentle ? 3 : a.accent >= 4 ? 8 : a.accent >= 2 ? 4 : 3;
  const accent = a.accent > 0 ? pickAccentDrill([...input.weakPoints, ...input.learnerWeakPoints], { recentDrillIds: input.recentDrillIds, now: new Date(input.now), items: drillItems }) : null;

  // ---- assemble ----------------------------------------------------------------------------
  const steps: SessionStep[] = [];
  const push = (kind: SessionStep["kind"], minutes: number, title: string, payload: Record<string, unknown>) => {
    steps.push({ id: `${kind}-${steps.length + 1}`, kind, minutes: Math.max(0.5, minutes), title, payload, done: false });
  };
  if (a.review > 0 && hasCards) {
    const p: WarmupPayload = { minutes: a.review, available: input.cards.due + input.cards.fresh };
    push("warmup_review", a.review, "Warm-up review", p);
  }
  let storyStepId: string | undefined;
  if (storyPayload && a.story > 0) {
    push("story_beat", a.story, storyTitle(story, seg, replayOnly), storyPayload);
    storyStepId = steps[steps.length - 1]!.id;
  }
  if (a.report > 0 && (storyPayload || hasCards)) {
    const p: ReportPayload = { storyStepId, includeCards: hasCards };
    push("upgrade_report", a.report, "Upgrade Report", p);
  }
  if (accent) {
    const p: AccentPayload = { drillId: accent.drillId, title: accent.title, items: accent.items, reason: accent.reason, href: accent.href };
    push("accent_drill", a.accent, `Accent: ${accent.title}`, p);
  }

  return {
    id: input.id,
    date: input.date,
    minutes: Math.max(5, Math.round(steps.reduce((n, s) => n + s.minutes, 0))),
    mood,
    steps,
    currentStep: 0,
    stepState: {},
    startedAt: input.now,
  };
}
