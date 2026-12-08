/**
 * In-memory review session queue with same-session relearning.
 *
 * Spaced repetition works *between* sessions (FSRS); this class handles reinforcement
 * *within* a session: a card rated Again comes back 3-5 cards later, and a card still
 * in a short learning step (due within ~15 minutes) comes back near the end. This is
 * the "missed cards return in-session" behaviour from Anki and from the spec, and it
 * matters because a failed retrieval followed by a successful one a minute later is
 * one of the strongest memory signals there is.
 *
 * Pure and deterministic given an RNG, so it is unit-tested without a DB.
 */
import type { Rating } from "@/lib/schemas";

export const RETURN_MIN = 3;
export const RETURN_MAX = 5;
/** Safety valve: a card can only come back this many times in one session. */
export const MAX_RETURNS = 3;
/** A card whose next due is within this window comes back in the same session. */
export const SAME_SESSION_WINDOW_MS = 15 * 60_000;

export type SessionEntry<T> = { key: string; item: T; returns: number; failedOnce: boolean };

export class ReviewSession<T> {
  private queue: SessionEntry<T>[];
  readonly total: number;
  done = 0;
  correct = 0;
  again = 0;
  private rng: () => number;

  constructor(items: { key: string; item: T }[], rng: () => number = Math.random) {
    this.queue = items.map((x) => ({ ...x, returns: 0, failedOnce: false }));
    this.total = items.length;
    this.rng = rng;
  }

  get current(): SessionEntry<T> | undefined {
    return this.queue[0];
  }

  get remaining(): number {
    return this.queue.length;
  }

  get isDone(): boolean {
    return this.queue.length === 0;
  }

  /** Cards still to see, including returns (for the progress bar). */
  get progress(): number {
    const seen = this.done;
    return seen / Math.max(1, seen + this.queue.length);
  }

  /**
   * Record the answer to the current card. `nextDueMs` is when FSRS wants to see it
   * again; if that's within the session window the card returns later in this session.
   * Returns where the card was re-inserted (-1 if it left the queue).
   */
  answer(rating: Rating, nextDueMs?: number, nowMs: number = Date.now()): number {
    const cur = this.queue.shift();
    if (!cur) return -1;
    this.done++;
    if (rating === 1) { this.again++; cur.failedOnce = true; } else this.correct++;
    if (cur.returns >= MAX_RETURNS) return -1;
    let pos = -1;
    if (rating === 1) {
      // Again: back in 3-5 cards (random so Ivan can't predict it from position).
      pos = Math.min(this.queue.length, RETURN_MIN + Math.floor(this.rng() * (RETURN_MAX - RETURN_MIN + 1)));
    } else if (nextDueMs !== undefined && nextDueMs - nowMs <= SAME_SESSION_WINDOW_MS) {
      // Still in a learning step: see it once more near the end of the session.
      pos = this.queue.length;
    }
    if (pos >= 0) this.queue.splice(pos, 0, { ...cur, returns: cur.returns + 1 });
    return pos;
  }

  /** Drop the current card without grading (e.g. "skip" or a card that failed to render). */
  skip(): void {
    this.queue.shift();
  }
}
