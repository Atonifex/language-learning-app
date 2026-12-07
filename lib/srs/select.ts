/**
 * Pure selection logic for "what do I study now": daily caps, review prioritisation,
 * sibling spacing and type interleaving. No IndexedDB here, so it is unit-tested;
 * lib/srs/queue.ts loads the rows and calls these functions.
 *
 * Research notes behind the choices:
 *  - New cards are capped (15/day default) because each new card costs ~10 future
 *    reviews in its first month; uncapped imports are how Anki decks become unbearable.
 *  - Reviews are soft-capped (~150/day). When over the cap we show the cards with the
 *    lowest retrievability first (most at risk of being forgotten); the rest simply
 *    stay overdue, which FSRS handles gracefully on the next review.
 *  - Siblings (cards from the same note) are never introduced on the same day, and
 *    never shown back to back, so one card doesn't give away the answer to another.
 *  - Interleaving card types (spec principle 3) beats blocked practice for retention.
 */
import type { CardType } from "@/lib/schemas";
import type { LocalCard } from "@/lib/local/db";
import { retrievability } from "./fsrs";

export const REVIEW_SOFT_CAP = 150;
export const DEFAULT_NEW_PER_DAY = 15;

/** Order new cards are introduced within a note: understand first, then produce. */
export const TYPE_INTRO_ORDER: CardType[] = ["recognition", "listening", "cloze", "fast_speech", "tone", "register", "pattern", "say_it"];

export type SelectArgs = {
  cards: LocalCard[];
  now: Date;
  newPerDay: number;
  newIntroducedToday: number;
  reviewsDoneToday: number;
  /** Note ids that already had a card introduced today (sibling spacing). */
  notesIntroducedToday?: ReadonlySet<string>;
  reviewCap?: number;
};

export type Selection = { reviews: LocalCard[]; fresh: LocalCard[]; dueTotal: number; newAvailable: number };

/** Apply caps and priorities. Suspended cards never appear. */
export function selectForToday(a: SelectArgs): Selection {
  const nowIso = a.now.toISOString();
  const active = a.cards.filter((c) => !c.suspended);
  const due = active.filter((c) => c.fsrs.state !== 0 && c.due <= nowIso);
  // Lowest retrievability first: the memories most at risk get rescued first.
  const withR = due.map((c) => ({ c, r: retrievability(c.fsrs, a.now) }));
  // Learning/relearning cards (state 1/3) are mid-step and short: always show them first.
  withR.sort((x, y) => rank(x.c) - rank(y.c) || x.r - y.r);
  const reviewRoom = Math.max(0, (a.reviewCap ?? REVIEW_SOFT_CAP) - a.reviewsDoneToday);
  const reviews = withR.slice(0, reviewRoom).map((x) => x.c);

  const newRoom = Math.max(0, a.newPerDay - a.newIntroducedToday);
  const blockedNotes = new Set(a.notesIntroducedToday ?? []);
  const fresh: LocalCard[] = [];
  const newCards = active.filter((c) => c.fsrs.state === 0);
  // Oldest notes first (import order = Ivan's priority order from triage), then by type order.
  newCards.sort((x, y) => x.createdAt.localeCompare(y.createdAt) || TYPE_INTRO_ORDER.indexOf(x.cardType) - TYPE_INTRO_ORDER.indexOf(y.cardType));
  for (const c of newCards) {
    if (fresh.length >= newRoom) break;
    if (blockedNotes.has(c.noteId)) continue;
    blockedNotes.add(c.noteId); // at most one new card per note per day
    fresh.push(c);
  }
  return { reviews, fresh, dueTotal: due.length, newAvailable: newCards.length };
}

function rank(c: LocalCard): number {
  return c.fsrs.state === 1 || c.fsrs.state === 3 ? 0 : 1;
}

/**
 * Interleave so that consecutive cards differ in type where possible and siblings
 * are never adjacent. Greedy: at each step take the first remaining card whose type
 * and note differ from the previous card's; fall back to note-only, then anything.
 */
export function interleave<T extends { card: Pick<LocalCard, "cardType" | "noteId"> }>(items: T[]): T[] {
  const rest = [...items];
  const out: T[] = [];
  while (rest.length) {
    const prev = out[out.length - 1];
    let idx = prev ? rest.findIndex((x) => x.card.cardType !== prev.card.cardType && x.card.noteId !== prev.card.noteId) : 0;
    if (idx < 0 && prev) idx = rest.findIndex((x) => x.card.noteId !== prev.card.noteId);
    if (idx < 0) idx = 0;
    out.push(rest.splice(idx, 1)[0]!);
  }
  return out;
}

/**
 * Mix new cards into reviews evenly (one new card every k reviews) rather than
 * dumping them at the end, so a short session still introduces something new.
 */
export function mixNew<T>(reviews: T[], fresh: T[]): T[] {
  if (fresh.length === 0) return reviews;
  if (reviews.length === 0) return fresh;
  const every = Math.max(1, Math.floor(reviews.length / fresh.length));
  const out: T[] = [];
  let f = 0;
  reviews.forEach((r, i) => {
    out.push(r);
    if ((i + 1) % every === 0 && f < fresh.length) out.push(fresh[f++]!);
  });
  while (f < fresh.length) out.push(fresh[f++]!);
  return out;
}

/** Seconds a card of each type takes on average, used to fit a queue into N minutes. */
export const SECONDS_PER_CARD: Record<CardType, number> = {
  recognition: 6, listening: 8, cloze: 10, tone: 10, fast_speech: 12, register: 18, pattern: 25, say_it: 20,
};

/** Trim a queue so its estimated duration fits the minutes available. */
export function fitToMinutes<T extends { card: Pick<LocalCard, "cardType"> }>(items: T[], minutes: number): T[] {
  let budget = minutes * 60;
  const out: T[] = [];
  for (const it of items) {
    const cost = SECONDS_PER_CARD[it.card.cardType];
    if (budget - cost < 0 && out.length > 0) break;
    budget -= cost;
    out.push(it);
  }
  return out;
}
