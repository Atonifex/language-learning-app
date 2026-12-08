/**
 * Data for the Today screen (spec 6.2), split so the first paint needs IndexedDB only
 * (design principle 4: open to a ready session in under 2 seconds):
 *
 *  - `todaySnapshot()` reads everything local in one go: resumable session, due count,
 *    rewards ring, pending Life Hook debriefs, onboarding state and the cached story
 *    card + Narrator line.
 *  - `refreshStoryCard()` and `narratorLineForToday()` run after paint and may use the
 *    network; both cache in kv so the next open is instant again.
 */
import { z } from "zod";
import { db, kvGet, kvSet, type StoryRun } from "@/lib/local/db";
import { getLearnerModel, getProfile } from "@/lib/local/profile";
import { postJson } from "@/lib/client/api";
import { pendingLifeHookDebriefs } from "@/lib/progress/lifehooks";
import { rewardsSnapshot } from "@/lib/rewards/engine";
import { getDueCount } from "@/lib/srs/queue";
import { toTarget } from "@/lib/accent/pick";
import { fetchStory } from "@/lib/story/client";
import { nextChapterId } from "@/lib/story/run";
import type { PlayableStory } from "@/lib/story/types";
import type { SessionPlan } from "@/lib/schemas";
import { currentRun } from "./inputs";
import { DEFAULT_STORY } from "./planner";
import { END_KEY, lastFinishedSession, minutesPractised, resumableSession, studyDay } from "./store";

export const STORY_CARD_KEY = "today:storyCard";
export const NARRATOR_KEY = "today:narrator";
/** Set by the onboarding flow when it finishes or is skipped. */
export const ONBOARDING_KEY = "onboarding.done";

export type StoryCard = {
  slug: string;
  title: { zh: string; en: string };
  tagline: string;
  started: boolean;
  complete: boolean;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: { zh: string; en: string };
  /** The last finished chapter's cliffhanger: the reason to come back. */
  cliffhanger?: string;
  /** The current chapter's hook (used when there's no cliffhanger yet). */
  hook?: string;
  chaptersDone: number;
  chapterCount: number;
  next?: { number: number; title: { zh: string; en: string }; hook: string };
  /** run.updatedAt the card was built from (stale check). */
  runAt?: string;
};

/** Build the story card from content + run (pure). */
export function storyCardFrom(story: PlayableStory, run?: StoryRun): StoryCard {
  const chapters = story.chapters;
  const cur = chapters.find((c) => c.id === run?.chapterId) ?? chapters.find((c) => c.beats.length > 0) ?? chapters[0]!;
  const prev = chapters.filter((c) => run?.completedChapters.includes(c.id)).slice(-1)[0];
  const nextId = nextChapterId(story, cur.id);
  const next = nextId ? chapters.find((c) => c.id === nextId) : undefined;
  return {
    slug: story.slug,
    title: story.title,
    tagline: story.tagline,
    started: !!run,
    complete: run?.outcome === "complete",
    chapterId: cur.id,
    chapterNumber: cur.number,
    chapterTitle: cur.title,
    cliffhanger: prev?.cliffhanger,
    hook: cur.hook,
    chaptersDone: run?.completedChapters.length ?? 0,
    chapterCount: chapters.length,
    next: next ? { number: next.number, title: next.title, hook: next.hook } : undefined,
    runAt: run?.updatedAt,
  };
}

export async function cachedStoryCard(): Promise<StoryCard | null> {
  return kvGet<StoryCard | null>(STORY_CARD_KEY, null);
}

/** Rebuild the story card if the run moved since it was cached (network only then). */
export async function refreshStoryCard(): Promise<StoryCard | null> {
  const [cached, runs] = await Promise.all([cachedStoryCard(), db().storyRuns.toArray()]);
  const run = currentRun(runs);
  const slug = run?.storySlug ?? DEFAULT_STORY;
  if (cached && cached.slug === slug && cached.runAt === run?.updatedAt) return cached;
  try {
    const card = storyCardFrom(await fetchStory(slug), run);
    await kvSet(STORY_CARD_KEY, card);
    return card;
  } catch {
    return cached;
  }
}

export type TodaySnapshot = {
  resume?: SessionPlan;
  doneToday: SessionPlan[];
  due: { due: number; fresh: number; total: number };
  rewards: Awaited<ReturnType<typeof rewardsSnapshot>>;
  debriefs: Awaited<ReturnType<typeof pendingLifeHookDebriefs>>;
  onboarded: boolean;
  storyCard: StoryCard | null;
  narrator: NarratorCache | null;
  partnerName: string;
  learnerName: string;
  dailyMinutes: number;
};

export async function todaySnapshot(now = new Date()): Promise<TodaySnapshot> {
  const day = studyDay(now);
  const [resume, all, due, rewards, debriefs, onboardKv, profile, storyCard, narrator] = await Promise.all([
    resumableSession(now),
    db().sessions.where("date").equals(day).toArray(),
    getDueCount(now).catch(() => ({ due: 0, fresh: 0, total: 0, overCap: 0 })),
    rewardsSnapshot(now),
    pendingLifeHookDebriefs(now).catch(() => []),
    kvGet<boolean>(ONBOARDING_KEY, false),
    getProfile(),
    cachedStoryCard(),
    kvGet<NarratorCache | null>(NARRATOR_KEY, null),
  ]);
  return {
    resume,
    doneToday: (all as SessionPlan[]).filter((s) => !!s.endedAt),
    due,
    rewards,
    debriefs,
    onboarded: !!onboardKv || !!profile.onboardedAt,
    storyCard,
    narrator: narrator && narrator.day === day ? narrator : null,
    partnerName: profile.partnerName,
    learnerName: profile.displayName,
    dailyMinutes: profile.dailyMinutes,
  };
}

// ---- the Narrator's line ---------------------------------------------------------

const Line = z.object({ zh: z.string(), en: z.string(), mood: z.string().optional() });
export type NarratorCache = { day: string; key: string; line: z.infer<typeof Line> };

/** End-of-session facts the runner stores for the Narrator (stepState[END_KEY]). */
export type EndFacts = { highlight?: string; struggled?: string; minutes?: number };

/** Weak points in the Narrator's vocabulary (half_third, n_ng…), error log first. */
export function narratorWeakPoints(errorKeys: string[], learnerWeak: string[]): string[] {
  const out: string[] = [];
  for (const k of errorKeys) {
    const t = toTarget(k);
    if (t && !out.includes(t)) out.push(t);
  }
  for (const w of learnerWeak) if (!out.includes(w)) out.push(w);
  return out.slice(0, 8);
}

/**
 * Today's Narrator line, referencing the last session with real data. Cached per day
 * and per last session, so reopening the app doesn't refetch, but finishing a session
 * earns a fresh line.
 */
export async function narratorLineForToday(o: { storyCard: StoryCard | null; partnerName: string; streak: number; now?: Date }): Promise<NarratorCache["line"] | null> {
  const now = o.now ?? new Date();
  const day = studyDay(now);
  const last = await lastFinishedSession(now);
  const key = `${day}|${last?.id ?? "none"}|${o.storyCard?.slug ?? ""}`;
  const cached = await kvGet<NarratorCache | null>(NARRATOR_KEY, null);
  if (cached && cached.day === day && cached.key === key) return cached.line;

  const [learner, weak] = await Promise.all([getLearnerModel(), db().errorLog.where("status").equals("active").toArray()]);
  const facts = (last?.stepState[END_KEY] ?? {}) as EndFacts;
  const card = o.storyCard;
  const body = {
    moment: "session_open" as const,
    learnerModel: { estLevel: learner.estLevel, hskBand: learner.hskBand, knownWordCount: learner.knownWordCount, structuresUsed: learner.structuresUsed.slice(0, 40) },
    weakPoints: narratorWeakPoints(weak.sort((a, b) => b.count - a.count).map((e) => e.key), learner.weakPoints),
    lastSession: last ? {
      date: last.date,
      minutes: Math.min(300, facts.minutes ?? minutesPractised(last)),
      highlight: facts.highlight?.slice(0, 140),
      struggled: facts.struggled?.slice(0, 140),
      streakDays: Math.min(3650, o.streak),
    } : undefined,
    story: card ? {
      slug: card.slug,
      title: { zh: card.title.zh.slice(0, 40), en: card.title.en.slice(0, 80) },
      chapterTitle: { zh: card.chapterTitle.zh.slice(0, 40), en: card.chapterTitle.en.slice(0, 80) },
      chapterNumber: card.chapterNumber,
      cliffhanger: card.cliffhanger?.slice(0, 300),
    } : undefined,
    partnerName: o.partnerName.length <= 16 ? o.partnerName : undefined,
    date: day,
  };
  try {
    const line = await postJson("/api/story/narrator", body, Line);
    await kvSet(NARRATOR_KEY, { day, key, line } satisfies NarratorCache);
    return line;
  } catch {
    return cached?.line ?? null; // the Narrator is flavour, never a gate
  }
}
