/**
 * Variable-ratio reward schedule (spec M1: "the positive rewards should be irregular,
 * because those last longer in the human brain").
 *
 * Behavioural research (Ferster & Skinner's schedules of reinforcement; the dopamine
 * reward-prediction-error work by Schultz) shows that rewards arriving after an
 * unpredictable number of responses sustain behaviour far better than fixed ones,
 * and resist extinction. Slot machines exploit this; we use a gentle version on
 * *correct answers only*, so the surprise reinforces retrieval, not mere tapping.
 *
 * Design:
 *  - A surprise chest opens after N correct answers, where N is drawn fresh each time
 *    from a bounded triangular distribution on [MIN_GAP, MAX_GAP] (mean ≈ 12). Bounded
 *    so it never feels broken (no 40-answer droughts) and never trivial (min 4).
 *  - Chest contents vary too (fun fact, fast-speech gem, character postcard, double-XP
 *    window), with rarer items rarer, a second layer of unpredictability.
 *  - Occasional "lucky" bonus XP on single answers (p = 4%).
 *  - Seeded RNG: deterministic for tests, and the RNG state persists so reloading
 *    the app can't be used to re-roll.
 */

export const MIN_GAP = 4;
export const MAX_GAP = 20;
export const LUCKY_P = 0.04;

/** mulberry32: tiny, fast, good-enough PRNG with a 32-bit state we can persist. */
export function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

/** A stateful RNG view over a persisted 32-bit state. */
export class Rng {
  constructor(public state: number) {}
  next(): number {
    const r = nextRandom(this.state);
    this.state = r.state;
    return r.value;
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
}

/**
 * Gap until the next chest: sum of two uniform integers → triangular on
 * [MIN_GAP, MAX_GAP], mean (MIN_GAP + MAX_GAP) / 2 = 12, mode 12. Triangular rather
 * than uniform so mid-range gaps are most common but short and long ones still happen.
 */
export function drawGap(rng: Rng): number {
  const half = (MAX_GAP - MIN_GAP) / 2;
  return MIN_GAP + rng.int(0, Math.floor(half)) + rng.int(0, Math.ceil(half));
}

export type ChestKind = "fun_fact" | "fast_speech_gem" | "postcard" | "double_xp";

/** Rarity table: common → rare. Weights sum to 100. */
export const CHEST_WEIGHTS: Record<ChestKind, number> = { fun_fact: 45, fast_speech_gem: 30, postcard: 15, double_xp: 10 };

export function drawChestKind(rng: Rng): ChestKind {
  let roll = rng.next() * 100;
  for (const [kind, w] of Object.entries(CHEST_WEIGHTS) as [ChestKind, number][]) {
    if (roll < w) return kind;
    roll -= w;
  }
  return "fun_fact";
}

export type ScheduleState = { rng: number; correctSinceChest: number; nextChestAt: number };

export function initSchedule(seed: number): ScheduleState {
  const rng = new Rng(seed);
  const nextChestAt = drawGap(rng);
  return { rng: rng.state, correctSinceChest: 0, nextChestAt };
}

export type Tick = { state: ScheduleState; chest?: ChestKind; lucky: boolean };

/** Advance the schedule by one answer. Only correct answers move it forward. */
export function tick(s: ScheduleState, correct: boolean): Tick {
  if (!correct) return { state: s, lucky: false };
  const rng = new Rng(s.rng);
  const lucky = rng.next() < LUCKY_P;
  const count = s.correctSinceChest + 1;
  if (count >= s.nextChestAt) {
    const chest = drawChestKind(rng);
    const nextChestAt = drawGap(rng);
    return { state: { rng: rng.state, correctSinceChest: 0, nextChestAt }, chest, lucky };
  }
  return { state: { ...s, rng: rng.state, correctSinceChest: count }, lucky };
}
