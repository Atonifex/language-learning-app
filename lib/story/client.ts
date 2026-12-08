/**
 * Browser-side access to story content and story routes. Built-in stories come from
 * /api/story/content/<slug>; Remix and Life Hook stories live only in IndexedDB and are
 * sent back (with their server signature) whenever a route needs them.
 */
import { z } from "zod";
import { getJson, postJson } from "@/lib/client/api";
import { knownWordSet, getLearnerModel, getProfile } from "@/lib/local/profile";
import type { StoryRun } from "@/lib/local/db";
import { GeneratedPassage, SideQuest, type LearnerBrief, type PlayableStory, type StorySummary } from "./types";
import { getRemix } from "./run-store";
import { storyLeechWords } from "@/lib/srs/leech";

const Any = z.any();

export function isLocalStory(slug: string): boolean {
  return slug.startsWith("remix-") || slug.startsWith("lifehook-");
}

export async function fetchStory(slug: string): Promise<PlayableStory> {
  if (isLocalStory(slug)) {
    const s = await getRemix(slug);
    if (!s) throw new Error("This story isn't on this device.");
    return s;
  }
  return (await getJson(`/api/story/content/${encodeURIComponent(slug)}`, Any)) as PlayableStory;
}

export async function fetchLibrary(lang: "zh" | "es"): Promise<{ stories: StorySummary[]; sideQuests: SideQuest[] }> {
  return (await getJson(`/api/story/list?lang=${lang}`, Any)) as { stories: StorySummary[]; sideQuests: SideQuest[] };
}

/** Signed content to send back for local stories; undefined for built-in ones. */
export function signedOf(story: Pick<PlayableStory, "sig">): PlayableStory | undefined {
  return story.sig ? (story as PlayableStory) : undefined;
}

export async function learnerBrief(): Promise<LearnerBrief> {
  const m = await getLearnerModel();
  return { estLevel: m.estLevel, hskBand: m.hskBand, weakPoints: m.weakPoints.slice(0, 10), structuresUsed: m.structuresUsed.slice(0, 40) };
}

/**
 * Ivan's known words as a compact list for the validator. Sent only when the lexicon
 * is big enough to beat the server's HSK approximation (≥ 300 words).
 */
export async function knownList(): Promise<string[] | undefined> {
  try {
    const set = await knownWordSet();
    if (set.size < 300) return undefined;
    return [...set].filter((w) => w.length <= 8).slice(0, 15000);
  } catch {
    return undefined;
  }
}

/** Partner name only if it passes the server's SafeName shape (letters, ≤ 16). */
export async function partnerName(): Promise<string | undefined> {
  const p = await getProfile();
  return /^[\p{L}\p{M} ·'-]{1,16}$/u.test(p.partnerName) ? p.partnerName : undefined;
}

const GenerateResponse = z.object({ passages: z.record(z.string(), GeneratedPassage) });

/** Ask the server for a chapter's generated beats (pre-generation when a chapter starts). */
export async function generatePassages(story: PlayableStory, chapterId: string, run?: Pick<StoryRun, "flags" | "meters">): Promise<Record<string, GeneratedPassage>> {
  const chapter = story.chapters.find((c) => c.id === chapterId);
  if (!chapter || !chapter.beats.some((b) => b.type === "generated")) return {};
  const [learner, known, name, leech] = await Promise.all([learnerBrief(), knownList(), partnerName(), storyLeechWords().catch(() => [])]);
  const res = await postJson("/api/story/generate", {
    slug: story.slug, story: signedOf(story), chapterId, run: run ? { flags: run.flags, meters: run.meters } : undefined, learner, known, partnerName: name,
    // Leech cards flagged for a story placement: the writer works up to 3 into the scene.
    leechWords: leech.length ? leech : undefined,
  }, GenerateResponse);
  return res.passages;
}

export type PatternInfo = { id: string; pattern: string; meaning_en: string; example?: { zh: string; en: string } };

let patternsPromise: Promise<Record<string, PatternInfo>> | null = null;
/** Pattern strings for display ("既然…就…") and client-side detection; cached per page load. */
export function fetchPatterns(): Promise<Record<string, PatternInfo>> {
  patternsPromise ??= getJson("/api/story/patterns", Any).then((x) => x as Record<string, PatternInfo>).catch(() => { patternsPromise = null; return {}; });
  return patternsPromise;
}
