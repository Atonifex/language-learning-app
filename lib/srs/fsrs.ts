/**
 * FSRS engine: a thin, pure wrapper around ts-fsrs 5.4.2 (the FSRS-6 algorithm).
 *
 * What it adds on top of the library:
 *  - our own FsrsState shape (ISO strings, JSON-safe, matches lib/schemas/srs.ts),
 *  - parameters from the profile (target retention, max interval) with fuzz on,
 *  - a load balancer that nudges review due dates to the lightest day inside the
 *    fuzz window, so reviews don't pile up on one day,
 *  - leech detection (8 lapses, like Anki's default).
 *
 * Everything here is pure (no IndexedDB) so it is fully unit-tested; lib/srs/review.ts
 * does the persistence.
 *
 * Why FSRS: it models each card's stability (how long memory lasts) and difficulty,
 * and schedules the next review for when recall probability drops to the target
 * (90% by default). Compared to SM-2 it needs 20-30% fewer reviews for the same
 * retention.
 */
import { createEmptyCard, fsrs, generatorParameters, get_fuzz_range, type Card as FsrsCard, type FSRS, type Grade } from "ts-fsrs";
import type { FsrsState, Rating } from "@/lib/schemas";

export const LEECH_LAPSES = 8;
export const DEFAULT_RETENTION = 0.9;
export const DEFAULT_MAX_INTERVAL = 3650; // 10 years; Ivan's horizon is far shorter, but don't cap mature cards artificially
/** Day boundary: like Anki, a "day" starts at 4 a.m. so a late-night session counts as the same day. */
export const DAY_ROLLOVER_HOURS = 4;

export type SchedulerOptions = { retention?: number; maxInterval?: number; fuzz?: boolean };

const cache = new Map<string, FSRS>();

/** One scheduler instance per parameter set (they are cheap, but caching keeps it tidy). */
export function scheduler(o: SchedulerOptions = {}): FSRS {
  const retention = clampRetention(o.retention ?? DEFAULT_RETENTION);
  const maxInterval = o.maxInterval ?? DEFAULT_MAX_INTERVAL;
  const fuzz = o.fuzz ?? true;
  const key = `${retention}:${maxInterval}:${fuzz}`;
  let f = cache.get(key);
  if (!f) {
    f = fsrs(
      generatorParameters({
        request_retention: retention,
        maximum_interval: maxInterval,
        enable_fuzz: fuzz,
        // Short-term steps make "Again" come back in minutes (same-session relearning),
        // which is what Ivan expects from Anki.
        enable_short_term: true,
        learning_steps: ["1m", "10m"],
        relearning_steps: ["10m"],
      }),
    );
    cache.set(key, f);
  }
  return f;
}

function clampRetention(r: number): number {
  return Math.min(0.97, Math.max(0.7, r));
}

/** ts-fsrs card → our JSON-safe state. */
export function toState(c: FsrsCard): FsrsState {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review ? c.last_review.toISOString() : undefined,
  };
}

/** Our state → ts-fsrs card. */
export function fromState(s: FsrsState): FsrsCard {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: s.elapsed_days,
    scheduled_days: s.scheduled_days,
    learning_steps: s.learning_steps ?? 0,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    last_review: s.last_review ? new Date(s.last_review) : undefined,
  };
}

/** A brand-new card, due now. */
export function newState(now: Date = new Date()): FsrsState {
  return toState(createEmptyCard(now));
}

export type ScheduleResult = { before: FsrsState; after: FsrsState; leechNow: boolean };

/**
 * Apply one rating. Returns before/after states (both go into the review log so FSRS
 * parameters can be re-optimised from Ivan's own history later) and whether this
 * review just turned the card into a leech.
 */
export function schedule(before: FsrsState, rating: Rating, now: Date = new Date(), o: SchedulerOptions = {}): ScheduleResult {
  const item = scheduler(o).next(fromState(before), now, rating as Grade);
  const after = toState(item.card);
  return { before, after, leechNow: before.lapses < LEECH_LAPSES && after.lapses >= LEECH_LAPSES };
}

/** Next due date for each rating, for the "10m · 1d · 3d · 9d" hints on the rating buttons. */
export function previewDue(state: FsrsState, now: Date = new Date(), o: SchedulerOptions = {}): Record<Rating, Date> {
  const p = scheduler({ ...o, fuzz: false }).repeat(fromState(state), now);
  return { 1: p[1].card.due, 2: p[2].card.due, 3: p[3].card.due, 4: p[4].card.due };
}

/** Human interval label: "1m", "10m", "3h", "4d", "2mo", "1.5y". */
export function intervalLabel(from: Date, to: Date): string {
  const mins = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (mins < 60) return `${mins}m`;
  const hours = mins / 60;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, "")}y`;
}

/** Probability Ivan still remembers the card now (0..1). New cards count as 0. */
export function retrievability(state: FsrsState, now: Date = new Date()): number {
  if (state.state === 0) return 0;
  return scheduler().get_retrievability(fromState(state), now, false);
}

export function isLeech(state: Pick<FsrsState, "lapses">): boolean {
  return state.lapses >= LEECH_LAPSES;
}

/** "YYYY-MM-DD" of the learner's study day (local time, 4 a.m. rollover). */
export function dayKey(d: Date): string {
  const shifted = new Date(d.getTime() - DAY_ROLLOVER_HOURS * 3_600_000);
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, "0");
  const day = String(shifted.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Start of the study day containing `d` (local 4 a.m.). */
export function startOfStudyDay(d: Date): Date {
  const shifted = new Date(d.getTime() - DAY_ROLLOVER_HOURS * 3_600_000);
  shifted.setHours(0, 0, 0, 0);
  return new Date(shifted.getTime() + DAY_ROLLOVER_HOURS * 3_600_000);
}

/**
 * Load balancing (spec 6.3 "daily load balancing"). ts-fsrs fuzz already spreads
 * intervals randomly; we go one step further and move a review to the least-loaded
 * day inside the same fuzz window, preferring the day closest to the FSRS choice.
 * Only reviews ≥ 3 days out are moved (short intervals must stay exact), and never
 * outside the fuzz range, so retention is unaffected in practice.
 *
 * `loadForDay` returns how many cards are already due on a given day key.
 */
export function balanceDue(after: FsrsState, now: Date, loadForDay: (day: string) => number, maxInterval = DEFAULT_MAX_INTERVAL): FsrsState {
  if (after.state !== 2 || after.scheduled_days < 3) return after;
  const { min_ivl, max_ivl } = get_fuzz_range(after.scheduled_days, after.elapsed_days, maxInterval);
  let best = after.scheduled_days;
  let bestLoad = Number.POSITIVE_INFINITY;
  for (let ivl = min_ivl; ivl <= max_ivl; ivl++) {
    const load = loadForDay(dayKey(addDays(now, ivl)));
    const better = load < bestLoad || (load === bestLoad && Math.abs(ivl - after.scheduled_days) < Math.abs(best - after.scheduled_days));
    if (better) { best = ivl; bestLoad = load; }
  }
  if (best === after.scheduled_days) return after;
  // Keep the same time of day as FSRS chose; only the day moves.
  const due = addDays(new Date(after.due), best - after.scheduled_days);
  return { ...after, scheduled_days: best, due: due.toISOString() };
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}
