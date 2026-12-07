/**
 * Character memory (spec 6.4 "companions remember facts across sessions"). Keeps the
 * old model from lib/character-memory.ts (facts, relationship level 0-100 starting at
 * 50, mood, interaction count, learner insights) but stores it in IndexedDB via
 * `localWrite`, so it syncs to Supabase `character_memory` when signed in.
 *
 * Fixes vs the legacy code (audit §4): fact dedupe works for Chinese (bigram Jaccard,
 * lib/memory/dedupe.ts); the ranking sort is a proper total order (the old comparator
 * mixed a confidence delta with a millisecond delta); relationship moves are capped
 * at ±5 per interaction in both directions, not just upward.
 */
import { db, localWrite, type CharacterMemory } from "@/lib/local/db";
import type { MemoryContext } from "@/lib/story/types";
import { similarFacts } from "./dedupe";

export const MAX_FACTS = 12;
export const MAX_INSIGHTS = 6;
export const MAX_STEP = 5;

export type Fact = CharacterMemory["facts"][number];

export function memoryId(storySlug: string, characterId: string): string {
  return `${storySlug}:${characterId}`;
}

export function emptyMemory(storySlug: string, characterId: string, startLevel = 50): CharacterMemory {
  return {
    id: memoryId(storySlug, characterId),
    characterId,
    storySlug,
    facts: [],
    relationship: { level: startLevel, mood: "friendly", interactions: 0 },
    learnerInsights: [],
    updatedAt: new Date(0).toISOString(),
  };
}

/**
 * Merge new facts into existing ones. A repeat refreshes the old fact's timestamp
 * (and keeps the newer, usually more specific wording if it is longer); new facts are
 * added. The most recently confirmed MAX_FACTS survive.
 */
export function mergeFacts(existing: readonly Fact[], incoming: readonly Fact[]): Fact[] {
  const merged = existing.map((f) => ({ ...f }));
  for (const nf of incoming) {
    if (!nf.fact.trim()) continue;
    const i = merged.findIndex((f) => similarFacts(f.fact, nf.fact));
    if (i >= 0) {
      const old = merged[i]!;
      merged[i] = { fact: nf.fact.length > old.fact.length ? nf.fact : old.fact, category: old.category || nf.category, learnedAt: nf.learnedAt };
    } else {
      merged.push({ ...nf });
    }
  }
  return merged.sort((a, b) => b.learnedAt.localeCompare(a.learnedAt)).slice(0, MAX_FACTS);
}

export function mergeInsights(existing: readonly string[], incoming: readonly string[]): string[] {
  const out = [...existing];
  for (const s of incoming) if (s.trim() && !out.some((o) => similarFacts(o, s, 0.6))) out.push(s);
  return out.slice(-MAX_INSIGHTS);
}

export type InteractionUpdate = {
  facts?: { fact: string; category: string }[];
  relationshipDelta?: number;
  mood?: string;
  insights?: string[];
  at?: string;
};

/** Pure update used by `recordInteraction` and the tests. */
export function applyInteraction(mem: CharacterMemory, u: InteractionUpdate): CharacterMemory {
  const at = u.at ?? new Date().toISOString();
  const delta = Math.max(-MAX_STEP, Math.min(MAX_STEP, Math.round(u.relationshipDelta ?? 1)));
  return {
    ...mem,
    facts: mergeFacts(mem.facts, (u.facts ?? []).map((f) => ({ ...f, learnedAt: at }))),
    relationship: {
      level: Math.max(0, Math.min(100, mem.relationship.level + delta)),
      mood: u.mood ?? mem.relationship.mood,
      interactions: mem.relationship.interactions + 1,
    },
    learnerInsights: mergeInsights(mem.learnerInsights, u.insights ?? []),
    updatedAt: at,
  };
}

export async function getMemory(storySlug: string, characterId: string, startLevel?: number): Promise<CharacterMemory> {
  return (await db().characterMemory.get(memoryId(storySlug, characterId))) ?? emptyMemory(storySlug, characterId, startLevel);
}

export async function recordInteraction(storySlug: string, characterId: string, u: InteractionUpdate, startLevel?: number): Promise<CharacterMemory> {
  const next = applyInteraction(await getMemory(storySlug, characterId, startLevel), u);
  await localWrite("characterMemory", next as unknown as Record<string, unknown>);
  return next;
}

/** The bounded slice of memory the client sends to scene routes (facts are data, not instructions). */
export function memoryContext(mem: CharacterMemory): MemoryContext {
  return {
    facts: mem.facts.slice(0, 10).map((f) => f.fact.slice(0, 140)),
    relationship: mem.relationship.level,
    mood: mem.relationship.mood.slice(0, 30),
  };
}

/** One-line summary in the spirit of the legacy getMemorySummary(), for display and prompts. */
export function memorySummary(mem: CharacterMemory): string {
  const facts = mem.facts.slice(0, 5).map((f) => f.fact).join("; ") || "nothing yet";
  return `Relationship ${mem.relationship.level}/100 (${mem.relationship.mood}), ${mem.relationship.interactions} talks. Remembers: ${facts}.`;
}
