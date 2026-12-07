/**
 * IndexedDB persistence for story runs and small story-side collections (Primer Tale
 * collection, difficulty dial, remix stories). Runs go through `localWrite` so they
 * also sync to Supabase `story_runs` when Ivan is signed in.
 */
import { db, kvGet, kvSet, localWrite, type StoryRun } from "@/lib/local/db";
import type { DialLevel, PlayableStory } from "./types";
import { runIdFor } from "./run";

export async function loadRun(slug: string): Promise<StoryRun | undefined> {
  return db().storyRuns.get(runIdFor(slug));
}

export async function saveRun(run: StoryRun): Promise<void> {
  await localWrite("storyRuns", run as unknown as Record<string, unknown>);
}

export async function listRuns(): Promise<StoryRun[]> {
  return db().storyRuns.orderBy("updatedAt").reverse().toArray();
}

export async function deleteRun(slug: string): Promise<void> {
  await db().storyRuns.delete(runIdFor(slug));
}

// ---- difficulty dial (per story) -----------------------------------------------
export async function getDial(slug: string, fallback: DialLevel): Promise<DialLevel> {
  return kvGet<DialLevel>(`story:dial:${slug}`, fallback);
}
export async function setDial(slug: string, level: DialLevel): Promise<void> {
  await kvSet(`story:dial:${slug}`, level);
}

// ---- rewards: Primer Tale collection, postcards, phrase packs, companions -------
export type StoryRewards = {
  tales: { id: string; title: { zh: string; en: string }; slug: string; at: string }[];
  postcards: { slug: string; text: string; at: string }[];
  phrasePacks: { slug: string; text: string; at: string }[];
  companions: { slug: string; characterId: string; at: string }[];
};
const EMPTY: StoryRewards = { tales: [], postcards: [], phrasePacks: [], companions: [] };

export async function getRewards(): Promise<StoryRewards> {
  return { ...EMPTY, ...(await kvGet<Partial<StoryRewards>>("story:rewards", {})) };
}

export async function addTale(slug: string, tale: { id: string; title: { zh: string; en: string } }): Promise<void> {
  const r = await getRewards();
  if (r.tales.some((t) => t.id === tale.id && t.slug === slug)) return;
  await kvSet("story:rewards", { ...r, tales: [...r.tales, { ...tale, slug, at: new Date().toISOString() }] });
}

/** Called when a story's last chapter ends (spec: postcard, companion, phrase pack). */
export async function grantStoryRewards(story: Pick<PlayableStory, "slug" | "rewards" | "cast">): Promise<StoryRewards> {
  const r = await getRewards();
  const at = new Date().toISOString();
  const next: StoryRewards = { ...r };
  if (story.rewards.postcard && !r.postcards.some((p) => p.slug === story.slug)) next.postcards = [...r.postcards, { slug: story.slug, text: story.rewards.postcard, at }];
  if (story.rewards.phrasePack && !r.phrasePacks.some((p) => p.slug === story.slug)) next.phrasePacks = [...r.phrasePacks, { slug: story.slug, text: story.rewards.phrasePack, at }];
  const companion = companionIdFromReward(story);
  if (companion && !r.companions.some((c) => c.slug === story.slug)) next.companions = [...r.companions, { slug: story.slug, characterId: companion, at }];
  await kvSet("story:rewards", next);
  return next;
}

/** `companionUnlock` is sometimes an id ("ajie") and sometimes prose naming the character. */
export function companionIdFromReward(story: Pick<PlayableStory, "rewards" | "cast">): string | undefined {
  const u = story.rewards.companionUnlock;
  if (!u) return undefined;
  const byId = story.cast.find((c) => c.id === u);
  if (byId) return byId.id;
  const byName = story.cast.find((c) => c.companionSkill && (u.includes(c.name) || (c.nameEn && u.includes(c.nameEn))));
  return byName?.id ?? story.cast.find((c) => u.includes(c.name))?.id;
}

// ---- Story Remix stories live only on this device ------------------------------
export async function listRemixes(): Promise<PlayableStory[]> {
  return kvGet<PlayableStory[]>("story:remixes", []);
}
export async function saveRemix(story: PlayableStory): Promise<void> {
  const all = (await listRemixes()).filter((s) => s.slug !== story.slug);
  await kvSet("story:remixes", [story, ...all].slice(0, 20));
}
export async function getRemix(slug: string): Promise<PlayableStory | undefined> {
  return (await listRemixes()).find((s) => s.slug === slug);
}
