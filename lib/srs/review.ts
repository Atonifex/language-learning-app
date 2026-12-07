/**
 * Persisting a review: FSRS step + load balancing + leech handling + review log, in
 * one place so every review surface (review session, Rip Through, Daily 15 warm-up,
 * games) records reviews identically.
 *
 * The review log keeps the before/after FSRS state, the suggested rating and the
 * response time, so FSRS parameters can later be re-optimised from Ivan's own history
 * (spec: monthly re-optimisation).
 */
import { db, localWrite, newId, type LocalCard } from "@/lib/local/db";
import { getProfile } from "@/lib/local/profile";
import type { Rating, ReviewLog } from "@/lib/schemas";
import { addDays, balanceDue, dayKey, DEFAULT_MAX_INTERVAL, schedule, startOfStudyDay } from "./fsrs";

export type ReviewInput = {
  card: LocalCard;
  rating: Rating;
  suggestedRating?: Rating;
  responseMs: number;
  answer?: unknown;
  feedbackId?: string;
  now?: Date;
};

export type ReviewOutcome = { card: LocalCard; log: ReviewLog; leechNow: boolean };

/** Count of cards due per study day in a window, for the load balancer. */
async function loadCounter(from: Date, to: Date): Promise<(day: string) => number> {
  const rows = await db().cards.where("due").between(from.toISOString(), to.toISOString(), true, true).toArray();
  const counts = new Map<string, number>();
  for (const c of rows) {
    if (c.suspended) continue;
    const k = dayKey(new Date(c.due));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return (day) => counts.get(day) ?? 0;
}

export async function recordReview(i: ReviewInput): Promise<ReviewOutcome> {
  const now = i.now ?? new Date();
  const profile = await getProfile();
  const opts = { retention: profile.targetRetention, maxInterval: DEFAULT_MAX_INTERVAL };
  const { before, after: raw, leechNow } = schedule(i.card.fsrs, i.rating, now, opts);

  let after = raw;
  if (raw.state === 2 && raw.scheduled_days >= 3) {
    // Look a little beyond the fuzz window; get_fuzz_range is at most ~±5% + a few days.
    const span = Math.ceil(raw.scheduled_days * 1.15) + 4;
    const counter = await loadCounter(startOfStudyDay(now), addDays(now, span));
    after = balanceDue(raw, now, counter, opts.maxInterval);
  }

  // Leech (8 lapses): suspend so it stops eating reviews; the hub offers a mnemonic,
  // a fresh example and a story placement to rescue it.
  const card: LocalCard = {
    ...i.card,
    fsrs: after,
    due: after.due,
    suspended: leechNow ? true : i.card.suspended,
    leech: i.card.leech || leechNow,
  };
  const log: ReviewLog = {
    id: newId("r"),
    cardId: card.id,
    rating: i.rating,
    suggestedRating: i.suggestedRating,
    responseMs: Math.max(0, Math.round(i.responseMs)),
    answer: i.answer,
    feedbackId: i.feedbackId,
    reviewedAt: now.toISOString(),
    before,
    after,
  };
  await localWrite("cards", card);
  await localWrite("reviewLogs", log);
  return { card, log, leechNow };
}

export type TodayStats = { reviewsDone: number; newIntroduced: number; notesIntroduced: Set<string>; again: number };

/** What Ivan has already done today (for caps and the hub). */
export async function todayStats(now: Date = new Date()): Promise<TodayStats> {
  const start = startOfStudyDay(now).toISOString();
  const logs = await db().reviewLogs.where("reviewedAt").aboveOrEqual(start).toArray();
  const newCardIds = new Set(logs.filter((l) => l.before.state === 0).map((l) => l.cardId));
  const notesIntroduced = new Set<string>();
  if (newCardIds.size) {
    const cards = await db().cards.bulkGet([...newCardIds]);
    for (const c of cards) if (c) notesIntroduced.add(c.noteId);
  }
  return {
    reviewsDone: logs.filter((l) => l.before.state !== 0).length,
    newIntroduced: newCardIds.size,
    notesIntroduced,
    again: logs.filter((l) => l.rating === 1).length,
  };
}

/** Un-suspend a card (e.g. after a leech rescue), keeping its leech history. */
export async function unsuspend(card: LocalCard): Promise<void> {
  await localWrite("cards", { ...card, suspended: false });
}

export async function setSuspended(card: LocalCard, suspended: boolean): Promise<void> {
  await localWrite("cards", { ...card, suspended });
}
