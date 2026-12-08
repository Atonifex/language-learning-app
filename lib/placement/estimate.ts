/**
 * Vocabulary-size estimate from the yes/no grid (spec 6.1 placement).
 *
 * Method (yes/no vocabulary test, Meara-style, with the classic correction for
 * guessing):
 *  1. Per HSK level, the hit rate h = "yes" answers / real words shown.
 *  2. The false-alarm rate f = "yes" answers / fake words shown (pooled across all
 *     rounds, because 2 traps per round is too few to use alone).
 *  3. Corrected known proportion p = (h − f) / (1 − f), clamped to 0..1. If he says
 *     yes to everything (h = f = 1), p = 0: we learned nothing, so we credit nothing.
 *     (The simpler "h − f" under-credits careful learners with a tiny f; this
 *     formula treats f as the chance he says yes to a word he doesn't know.)
 *  4. Knowing a harder level but not an easier one is noise, so the per-level
 *     estimates are made non-increasing with pool-adjacent-violators (weighted by
 *     words shown), the standard isotonic fit.
 *  5. Untested levels: below the easiest level tested we assume at least as well
 *     known (≥ 0.9, because the adaptive grid only climbs past a level he mostly
 *     knows); above the hardest tested, coverage halves per level. "7" is really
 *     the combined 7-9 band (5,603 words), so it is extrapolated as the mean of three
 *     steps (7, 8 and 9), otherwise that one big band would swamp the total.
 *  6. Vocabulary = Σ p(level) × words in that level.
 *
 * Pure and unit-tested; the grid UI and learner-model mapping only call these.
 */
import type { HskLevel, LevelBand } from "@/lib/schemas";

/** HSK 3.0 word counts per level in data/lexicon/hsk30.json (7 = the combined 7-9 band). */
export const HSK_LEVEL_SIZES: Record<number, number> = { 1: 506, 2: 750, 3: 950, 4: 973, 5: 1058, 6: 1120, 7: 5603 };
export const LEVELS = [1, 2, 3, 4, 5, 6, 7] as const;

export type GridAnswer = { zh: string; level: number; fake: boolean; yes: boolean };

export type LevelTally = { level: number; shown: number; yes: number };

export type VocabEstimate = {
  falseAlarmRate: number; // 0..1
  fakesShown: number;
  tallies: LevelTally[]; // real words only, tested levels
  known: Record<number, number>; // level → corrected, smoothed known proportion 0..1 (all levels)
  vocab: number; // rounded to the nearest 50
  hskBand: HskLevel;
  levelBand: LevelBand;
  /** True when the false-alarm rate is high enough that the estimate is shaky. */
  lowConfidence: boolean;
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Correction for guessing: p = (h − f) / (1 − f). */
export function correctForFalseAlarms(hitRate: number, falseAlarmRate: number): number {
  const f = clamp01(falseAlarmRate);
  if (f >= 1) return 0;
  return clamp01((clamp01(hitRate) - f) / (1 - f));
}

export function tallyAnswers(answers: readonly GridAnswer[]): { tallies: LevelTally[]; fakesShown: number; fakesYes: number } {
  const by = new Map<number, LevelTally>();
  let fakesShown = 0;
  let fakesYes = 0;
  for (const a of answers) {
    if (a.fake) {
      fakesShown++;
      if (a.yes) fakesYes++;
      continue;
    }
    const t = by.get(a.level) ?? { level: a.level, shown: 0, yes: 0 };
    t.shown++;
    if (a.yes) t.yes++;
    by.set(a.level, t);
  }
  return { tallies: [...by.values()].sort((x, y) => x.level - y.level), fakesShown, fakesYes };
}

/**
 * Pool-adjacent-violators for a non-increasing fit. Input in level order; output
 * values in the same order.
 */
export function isotonicNonIncreasing(values: readonly number[], weights: readonly number[]): number[] {
  type Block = { sum: number; w: number; n: number };
  const blocks: Block[] = [];
  values.forEach((v, i) => {
    const w = Math.max(1e-9, weights[i] ?? 1);
    blocks.push({ sum: v * w, w, n: 1 });
    // Merge while the previous block's mean is lower than this one's (a violation).
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.w >= b.sum / b.w) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, w: a.w + b.w, n: a.n + b.n });
    }
  });
  return blocks.flatMap((b) => Array<number>(b.n).fill(b.sum / b.w));
}

/** Highest level he knows at least 70% of (with non-increasing p that is the boundary). */
export function hskBandFor(known: Record<number, number>): HskLevel {
  let band = 1;
  for (const l of LEVELS) if ((known[l] ?? 0) >= 0.7) band = l;
  return band;
}

export const BELOW_FLOOR = 0.9;
export const ABOVE_DECAY = 0.5;
export const LOW_CONFIDENCE_FA = 0.3;

/** Decay factor from the hardest tested level to level `l` (7 = mean of 7, 8, 9). */
function stepsAbove(hi: number, l: number): number {
  const steps = l === 7 ? [7, 8, 9] : [l];
  return steps.reduce((s, k) => s + ABOVE_DECAY ** (k - hi), 0) / steps.length;
}

/**
 * CEFR-ish band from the HSK profile: the HSK band plus how far into the next level
 * he already is. HSK 3.0 ↔ CEFR is approximate (HSK 4 ≈ B1, HSK 5 ≈ B1+/B2, HSK 6 ≈
 * B2, 7-9 ≈ C1); using levels rather than the raw word count keeps the long 7-9 tail
 * from inflating the band.
 */
export function bandForLevels(known: Record<number, number>): LevelBand {
  const band = hskBandFor(known);
  const e = band + (band < 7 ? (known[band + 1] ?? 0) : 0);
  if (e < 3.5) return "A2";
  if (e < 4.5) return "B1";
  if (e < 5.25) return "B1+";
  if (e < 6) return "B2";
  if (e < 6.75) return "B2+";
  return "C1";
}

export function estimateVocab(answers: readonly GridAnswer[], sizes: Record<number, number> = HSK_LEVEL_SIZES): VocabEstimate {
  const { tallies, fakesShown, fakesYes } = tallyAnswers(answers);
  const f = fakesShown > 0 ? fakesYes / fakesShown : 0;
  const known: Record<number, number> = {};
  if (tallies.length > 0) {
    const raw = tallies.map((t) => correctForFalseAlarms(t.yes / t.shown, f));
    const fit = isotonicNonIncreasing(raw, tallies.map((t) => t.shown));
    tallies.forEach((t, i) => { known[t.level] = fit[i]!; });
    const lo = tallies[0]!;
    const hi = tallies[tallies.length - 1]!;
    for (const l of LEVELS) {
      if (known[l] !== undefined) continue;
      if (l < lo.level) known[l] = Math.max(known[lo.level]!, BELOW_FLOOR);
      else if (l > hi.level) known[l] = known[hi.level]! * stepsAbove(hi.level, l);
      else {
        // A gap between tested levels (rare: the grid moves one level at a time):
        // take the nearer tested level below, which keeps the curve non-increasing.
        const below = [...tallies].reverse().find((t) => t.level < l)!;
        known[l] = known[below.level]!;
      }
    }
  } else {
    for (const l of LEVELS) known[l] = 0;
  }
  const total = LEVELS.reduce((s, l) => s + (known[l] ?? 0) * (sizes[l] ?? 0), 0);
  const vocab = Math.round(total / 50) * 50;
  return {
    falseAlarmRate: f,
    fakesShown,
    tallies,
    known,
    vocab,
    hskBand: hskBandFor(known),
    levelBand: bandForLevels(known),
    lowConfidence: f >= LOW_CONFIDENCE_FA,
  };
}
