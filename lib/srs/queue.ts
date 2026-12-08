/**
 * Builds review queues from IndexedDB. Used by the Cards hub, the review session,
 * Rip Through and the Daily 15 planner (warm-up step), so they all agree on caps
 * and order. Works fully offline.
 */
import { db, type LocalCard } from "@/lib/local/db";
import { getProfile } from "@/lib/local/profile";
import type { CardType } from "@/lib/schemas";
import type { StoredNote } from "./factory";
import { fitToMinutes, interleave, mixNew, selectForToday } from "./select";
import { todayStats } from "./review";
import { prefetchAudio } from "@/lib/audio/speak";

export type SessionItem = { card: LocalCard; note: StoredNote };

export type QueueOptions = {
  /** Max cards in the queue. */
  limit?: number;
  /** Fit the queue into this many minutes (uses per-type time estimates). */
  minutes?: number;
  /** Restrict to some card types (Rip Through uses the fast ones). */
  types?: CardType[];
  /** Include new cards (default true). */
  includeNew?: boolean;
  now?: Date;
};

/** Card types fast enough for Rip Through's ~3 s/card swipe flow. */
export const RIP_TYPES: CardType[] = ["recognition", "listening", "fast_speech", "register"];

/**
 * The review queue: due reviews (most-at-risk first, soft cap 150/day) mixed with
 * today's allowance of new cards (one per note per day), interleaved by type.
 */
export async function buildReviewQueue(o: QueueOptions = {}): Promise<SessionItem[]> {
  const now = o.now ?? new Date();
  const [profile, stats] = await Promise.all([getProfile(), todayStats(now)]);
  const nowIso = now.toISOString();
  const d = db();
  // Only load what can matter: due cards and new cards (state 0 cards are due at creation).
  let cards = (await d.cards.where("due").belowOrEqual(nowIso).toArray()).filter((c) => !c.suspended);
  if (o.types) cards = cards.filter((c) => o.types!.includes(c.cardType));
  const sel = selectForToday({
    cards,
    now,
    newPerDay: o.includeNew === false ? 0 : profile.newCardsPerDay,
    newIntroducedToday: stats.newIntroduced,
    reviewsDoneToday: stats.reviewsDone,
    notesIntroducedToday: stats.notesIntroduced,
  });
  const chosen = mixNew(sel.reviews, sel.fresh);
  const notes = await d.notes.bulkGet([...new Set(chosen.map((c) => c.noteId))]);
  const byId = new Map(notes.filter(Boolean).map((n) => [n!.id, n as StoredNote]));
  let items: SessionItem[] = chosen.flatMap((card) => {
    const note = byId.get(card.noteId);
    return note ? [{ card, note }] : [];
  });
  items = interleave(items);
  if (o.minutes) items = fitToMinutes(items, o.minutes);
  if (o.limit !== undefined) items = items.slice(0, o.limit);
  prefetchQueueAudio(items);
  return items;
}

/** How many of the queue's clips to warm (a 15-minute session rarely gets past 30). */
const PREFETCH_CARDS = 30;

/**
 * Best effort: download today's card audio while online, so listening cards and the
 * card backs play on the subway too (lib/audio/speak caches clips in IndexedDB). Uses
 * the same text and default voice as the cards' AudioButton, so the cache keys match.
 * Never blocks the queue, never throws, does nothing offline or outside a browser.
 */
export function prefetchQueueAudio(items: readonly SessionItem[]): void {
  if (typeof window === "undefined" || typeof navigator === "undefined" || !navigator.onLine) return;
  const texts = [...new Set(items.slice(0, PREFETCH_CARDS).filter((it) => it.note.lang !== "es").map((it) => it.note.payload.fastSpeech?.careful ?? it.note.payload.zh).filter(Boolean))];
  if (texts.length) void prefetchAudio(texts).catch(() => undefined);
}

/** Number of reviews due now (respecting the daily soft cap) plus new cards available today. */
export async function getDueCount(now: Date = new Date()): Promise<{ due: number; fresh: number; total: number; overCap: number }> {
  const [profile, stats] = await Promise.all([getProfile(), todayStats(now)]);
  const cards = (await db().cards.where("due").belowOrEqual(now.toISOString()).toArray()).filter((c) => !c.suspended);
  const sel = selectForToday({
    cards,
    now,
    newPerDay: profile.newCardsPerDay,
    newIntroducedToday: stats.newIntroduced,
    reviewsDoneToday: stats.reviewsDone,
    notesIntroducedToday: stats.notesIntroduced,
  });
  return { due: sel.reviews.length, fresh: sel.fresh.length, total: sel.reviews.length + sel.fresh.length, overCap: sel.dueTotal - sel.reviews.length };
}

/** Practice queue for when nothing is due: the cards due soonest, so extra practice is still useful. */
export async function buildAheadQueue(limit = 20, types?: CardType[]): Promise<SessionItem[]> {
  const d = db();
  let cards = (await d.cards.orderBy("due").filter((c) => !c.suspended && c.fsrs.state !== 0).limit(limit * 3).toArray());
  if (types) cards = cards.filter((c) => types.includes(c.cardType));
  cards = cards.slice(0, limit);
  const notes = await d.notes.bulkGet([...new Set(cards.map((c) => c.noteId))]);
  const byId = new Map(notes.filter(Boolean).map((n) => [n!.id, n as StoredNote]));
  return interleave(cards.flatMap((card) => (byId.get(card.noteId) ? [{ card, note: byId.get(card.noteId)! }] : [])));
}

export type Distractor = { zh: string; en: string; pinyin?: string };

/**
 * Pool of other words for multiple-choice options. Prefers Ivan's own notes (similar
 * difficulty, so distractors are plausible); tops up from the HSK list when the deck
 * is small.
 */
export async function distractorPool(size = 300): Promise<Distractor[]> {
  const notes = await db().notes.limit(size).toArray();
  const pool: Distractor[] = notes.filter((n) => n.payload.en && n.kind !== "pattern").map((n) => ({ zh: n.payload.zh, en: n.payload.en, pinyin: n.payload.pinyin }));
  if (pool.length < 80) {
    const hsk = (await import("@/data/lexicon/hsk30.json")).default as { zh: string; pinyin: string; hsk: number; en: string }[];
    // Mid-level words make plausible distractors for a B1 learner.
    // Mid-level words make plausible distractors for a B1 learner; a stride spreads them across the alphabet.
    hsk.forEach((w, i) => {
      if (w.hsk >= 3 && w.hsk <= 5 && w.en && pool.length < 200 && i % 17 === 0) pool.push({ zh: w.zh, en: w.en, pinyin: w.pinyin });
    });
  }
  return pool;
}

/**
 * Skill drill: cards of one type (e.g. tones, patterns), due ones first, then the
 * soonest-due and new ones. Ivan chose this explicitly, so new cards may be included
 * beyond the sibling rule (they still count toward today's new-card total).
 */
export async function buildTypeDrill(type: CardType, limit = 12): Promise<SessionItem[]> {
  const d = db();
  const cards = (await d.cards.where("cardType").equals(type).filter((c) => !c.suspended).toArray())
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, limit);
  const notes = await d.notes.bulkGet([...new Set(cards.map((c) => c.noteId))]);
  const byId = new Map(notes.filter(Boolean).map((n) => [n!.id, n as StoredNote]));
  return interleave(cards.flatMap((card) => (byId.get(card.noteId) ? [{ card, note: byId.get(card.noteId)! }] : [])));
}
