/**
 * Estimator tests: the false-alarm correction, the isotonic smoothing, extrapolation
 * to untested levels, band mapping, and the adaptive staircase in grid.ts
 * (level moves, stop rule, determinism, no repeated words).
 */
import { describe, expect, it } from "vitest";
import { bandForLevels, correctForFalseAlarms, estimateVocab, HSK_LEVEL_SIZES, hskBandFor, isotonicNonIncreasing, type GridAnswer } from "./estimate";
import { answerRound, buildPool, currentRound, decideMove, gridAnswers, gridEstimate, MAX_ROUNDS, moves, newGrid, START_LEVEL, type GridState, type WordPool } from "./grid";
import type { FakeWordBank } from "./fake-words";

const answers = (level: number, real: number, yes: number, fakes = 0, fakeYes = 0): GridAnswer[] => [
  ...Array.from({ length: real }, (_, i) => ({ zh: `r${level}-${i}`, level, fake: false, yes: i < yes })),
  ...Array.from({ length: fakes }, (_, i) => ({ zh: `f${level}-${i}`, level, fake: true, yes: i < fakeYes })),
];

describe("correctForFalseAlarms", () => {
  it("leaves an honest learner's score alone", () => {
    expect(correctForFalseAlarms(0.75, 0)).toBe(0.75);
  });
  it("discounts yes-to-everything to zero", () => {
    expect(correctForFalseAlarms(1, 1)).toBe(0);
  });
  it("applies (h − f) / (1 − f) and clamps at 0", () => {
    expect(correctForFalseAlarms(0.8, 0.2)).toBeCloseTo(0.75);
    expect(correctForFalseAlarms(0.1, 0.3)).toBe(0);
  });
});

describe("isotonicNonIncreasing", () => {
  it("keeps an already decreasing curve", () => {
    expect(isotonicNonIncreasing([0.9, 0.6, 0.3], [1, 1, 1])).toEqual([0.9, 0.6, 0.3]);
  });
  it("pools a violation into its weighted mean", () => {
    const out = isotonicNonIncreasing([0.9, 0.5, 0.7], [1, 1, 3]);
    expect(out[0]).toBe(0.9);
    expect(out[1]).toBeCloseTo(0.65);
    expect(out[2]).toBeCloseTo(0.65);
  });
});

describe("estimateVocab", () => {
  it("estimates a mid-HSK-4 learner (spec: Ivan) at B1 with a few thousand words", () => {
    const est = estimateVocab([...answers(3, 8, 8, 2, 0), ...answers(4, 16, 12, 4, 0), ...answers(5, 16, 7, 4, 0)]);
    expect(est.falseAlarmRate).toBe(0);
    expect(est.known[1]).toBeGreaterThanOrEqual(0.9);
    expect(est.known[4]).toBeCloseTo(0.75);
    expect(est.known[6]).toBeCloseTo(est.known[5]! / 2);
    expect(est.vocab).toBeGreaterThan(2500);
    expect(est.vocab).toBeLessThan(4300);
    expect(est.hskBand).toBe(4);
    expect(est.levelBand).toBe("B1");
    expect(est.vocab % 50).toBe(0);
  });

  it("penalises false alarms: same hits, more trap yeses → smaller estimate and a warning", () => {
    const honest = estimateVocab([...answers(4, 16, 12, 4, 0), ...answers(5, 16, 8, 4, 0)]);
    const guessy = estimateVocab([...answers(4, 16, 12, 4, 2), ...answers(5, 16, 8, 4, 2)]);
    expect(guessy.falseAlarmRate).toBe(0.5);
    expect(guessy.vocab).toBeLessThan(honest.vocab);
    expect(guessy.lowConfidence).toBe(true);
    expect(honest.lowConfidence).toBe(false);
  });

  it("returns zero with no answers", () => {
    expect(estimateVocab([]).vocab).toBe(0);
  });

  it("caps at the full list for someone who knows everything", () => {
    const all = estimateVocab([1, 2, 3, 4, 5, 6, 7].flatMap((l) => answers(l, 8, 8, 2, 0)));
    const total = Object.values(HSK_LEVEL_SIZES).reduce((a, b) => a + b, 0);
    expect(all.vocab).toBe(Math.round(total / 50) * 50);
    expect(all.levelBand).toBe("C1");
  });
});

describe("bands", () => {
  it("maps the HSK profile to CEFR-ish bands", () => {
    const k = (band: number, next: number) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((l) => [l, l <= band ? 0.9 : l === band + 1 ? next : 0]));
    expect(bandForLevels(k(2, 0.3))).toBe("A2");
    expect(bandForLevels(k(4, 0.3))).toBe("B1");
    expect(bandForLevels(k(4, 0.6))).toBe("B1+");
    expect(bandForLevels(k(5, 0.5))).toBe("B2");
    expect(bandForLevels(k(7, 0))).toBe("C1");
  });
  it("HSK band is the highest level known ≥ 70%", () => {
    expect(hskBandFor({ 1: 1, 2: 0.95, 3: 0.9, 4: 0.72, 5: 0.5, 6: 0.2, 7: 0.1 })).toBe(4);
    expect(hskBandFor({ 1: 0.4 })).toBe(1);
  });
});

// --- adaptive staircase -------------------------------------------------------

const pool: WordPool = buildPool([1, 2, 3, 4, 5, 6, 7].flatMap((l) => Array.from({ length: 60 }, (_, i) => ({ zh: String.fromCodePoint(0x4e00 + l * 200 + i * 2, 0x4e01 + l * 200 + i * 2), hsk: l }))));
const fakes: FakeWordBank = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((l) => [String(l), Array.from({ length: 16 }, (_, i) => String.fromCodePoint(0x6000 + l * 100 + i * 2, 0x6001 + l * 100 + i * 2))]));

/** Simulated learner who knows every real word up to `knows` and says no to traps. */
function play(knows: number, seed = 1, sayYesToFakes = false): GridState {
  let s = newGrid(pool, fakes, seed);
  for (let guard = 0; guard < 10; guard++) {
    const r = currentRound(s);
    if (!r) break;
    const yes = r.items.filter((i) => (i.fake ? sayYesToFakes : i.level <= knows)).map((i) => i.zh);
    s = answerRound(s, yes, pool, fakes).state;
  }
  return s;
}

describe("adaptive grid", () => {
  it("starts at HSK 3 with 8 real words and 2 traps", () => {
    const s = newGrid(pool, fakes, 5);
    const r = currentRound(s)!;
    expect(r.level).toBe(START_LEVEL);
    expect(r.items.filter((i) => i.fake)).toHaveLength(2);
    expect(r.items.filter((i) => !i.fake)).toHaveLength(8);
  });

  it("decides moves on the corrected hit rate", () => {
    expect(decideMove(0.875, 0)).toBe("up");
    expect(decideMove(0.875, 0.5)).toBe("stay"); // (0.875 − 0.5) / 0.5 = 0.75: the traps cost him the climb
    expect(decideMove(0.375, 0)).toBe("down");
  });

  it("climbs for a strong learner and stops after a reversal", () => {
    const s = play(4);
    expect(s.done).toBe(true);
    expect(s.rounds.map((r) => r.level).slice(0, 3)).toEqual([3, 4, 5]);
    expect(moves(s)).toContain("down");
    expect(s.rounds.length).toBeLessThanOrEqual(MAX_ROUNDS);
    expect(gridEstimate(s).hskBand).toBe(4);
  });

  it("goes down for a beginner", () => {
    const s = play(1);
    expect(s.rounds[1]!.level).toBe(2);
    expect(gridEstimate(s).hskBand).toBeLessThanOrEqual(2);
  });

  it("never repeats a word and is deterministic per seed", () => {
    const s = play(5, 9);
    const all = gridAnswers(s).map((a) => a.zh);
    expect(new Set(all).size).toBe(all.length);
    expect(play(5, 9)).toEqual(s);
  });

  it("someone who ticks everything gets no credit", () => {
    const s = play(7, 3, true);
    expect(gridEstimate(s).vocab).toBe(0);
    expect(gridEstimate(s).lowConfidence).toBe(true);
  });

  it("rejects answering a finished grid", () => {
    const s = play(4);
    expect(() => answerRound(s, [], pool, fakes)).toThrow();
  });
});
