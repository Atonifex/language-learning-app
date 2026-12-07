/** Triage estimator maths: sampling, per-level rates, word priors, relevance ordering. */
import { describe, expect, it } from "vitest";
import type { ParsedCard } from "./parse";
import { bandFor, buildPile, endSummary, estimateLevels, orderTriage, planPile, relevanceScore, stratifiedSample, topicsFor, wordPrior, type PileWord } from "./triage";

function word(zh: string, level: number, en = "thing", extra: Partial<PileWord> = {}): PileWord {
  return { zh, pinyin: "", en, level, categories: [], topics: [], relevance: 0, ...extra };
}

function pileOf(counts: Record<number, number>): PileWord[] {
  return Object.entries(counts).flatMap(([lvl, n]) => Array.from({ length: n }, (_, i) => word(`w${lvl}-${i}`, Number(lvl))));
}

describe("stratifiedSample", () => {
  const pile = pileOf({ 1: 500, 2: 750, 3: 950, 4: 970, 5: 1050, 6: 1120, 7: 5600, 0: 600 });
  const s = stratifiedSample(pile, 40, 7);

  it("draws exactly n words, all from HSK levels", () => {
    expect(s).toHaveLength(40);
    expect(s.every((w) => w.level > 0)).toBe(true);
    expect(new Set(s.map((w) => w.zh)).size).toBe(40);
  });

  it("covers every level with at least 3 words, more for bigger levels", () => {
    const per = (l: number) => s.filter((w) => w.level === l).length;
    for (let l = 1; l <= 7; l++) expect(per(l)).toBeGreaterThanOrEqual(3);
    expect(per(7)).toBeGreaterThan(per(1));
  });

  it("is deterministic for a seed", () => {
    expect(stratifiedSample(pile, 40, 7).map((w) => w.zh)).toEqual(s.map((w) => w.zh));
    expect(stratifiedSample(pile, 40, 8).map((w) => w.zh)).not.toEqual(s.map((w) => w.zh));
  });

  it("copes with tiny piles", () => {
    expect(stratifiedSample(pileOf({ 1: 2 }), 40)).toHaveLength(2);
    expect(stratifiedSample([], 40)).toHaveLength(0);
  });
});

describe("estimateLevels", () => {
  it("uses Jeffreys smoothing and bands at 90% / 50%", () => {
    const answers = [
      ...Array.from({ length: 10 }, () => ({ level: 1, known: true })),
      ...Array.from({ length: 6 }, (_, i) => ({ level: 4, known: i < 4 })),
      ...Array.from({ length: 8 }, (_, i) => ({ level: 7, known: i < 1 })),
    ];
    const est = estimateLevels(answers, [1, 4, 7]);
    const e1 = est.find((e) => e.level === 1)!;
    expect(e1.rate).toBeCloseTo(10.5 / 11);
    expect(e1.band).toBe("known");
    expect(est.find((e) => e.level === 4)!.rate).toBeCloseTo(4.5 / 7);
    expect(est.find((e) => e.level === 4)!.band).toBe("triage");
    expect(est.find((e) => e.level === 7)!.band).toBe("later");
  });

  it("4 of 4 known does not claim certainty, 5 of 5 clears the bar", () => {
    const four = estimateLevels(Array.from({ length: 4 }, () => ({ level: 2, known: true })), [2]);
    expect(four[0]!.rate).toBeCloseTo(0.9);
    expect(four[0]!.band).toBe("triage");
    const five = estimateLevels(Array.from({ length: 5 }, () => ({ level: 2, known: true })), [2]);
    expect(five[0]!.band).toBe("known");
  });

  it("levels without answers borrow (monotonically) from the level below", () => {
    const est = estimateLevels([{ level: 1, known: true }, { level: 1, known: true }, { level: 1, known: false }], [1, 2]);
    expect(est[1]!.asked).toBe(0);
    expect(est[1]!.rate).toBeLessThanOrEqual(est[0]!.rate);
  });
});

describe("wordPrior", () => {
  const now = new Date("2026-12-07T00:00:00Z");
  it("raises the prior for recent correct Pleco reviews and lowers it for misses", () => {
    const good = wordPrior({ level: 4, categories: [], history: { reviewed: 3, correct: 3, incorrect: 0, lastReviewed: "2025-10-01T00:00:00Z" } }, 0.6, now);
    const bad = wordPrior({ level: 4, categories: [], history: { reviewed: 3, correct: 0, incorrect: 3, lastReviewed: "2025-10-01T00:00:00Z" } }, 0.6, now);
    expect(good).toBeCloseTo(0.9);
    expect(bad).toBeCloseTo(0.36);
  });
  it("old history counts less", () => {
    const old = wordPrior({ level: 4, categories: [], history: { reviewed: 3, correct: 3, incorrect: 0, lastReviewed: "2019-01-01T00:00:00Z" } }, 0.6, now);
    expect(old).toBeCloseTo(0.75);
  });
  it("Mastered category is a strong known signal, clamped to 1", () => {
    expect(wordPrior({ level: 1, categories: ["HSK 3.0/Mastered"] }, 0.95, now)).toBe(1);
  });
});

describe("planPile", () => {
  it("splits by band and estimates known words", () => {
    const pile = [...pileOf({ 1: 100, 4: 100, 7: 100 }), word("个人词", 0)];
    const est = estimateLevels([
      ...Array.from({ length: 10 }, () => ({ level: 1, known: true })),
      ...Array.from({ length: 10 }, (_, i) => ({ level: 4, known: i < 7 })),
      ...Array.from({ length: 10 }, () => ({ level: 7, known: false })),
    ], [1, 4, 7]);
    const plan = planPile(pile, est);
    expect(plan.known).toHaveLength(100);
    expect(plan.triage).toHaveLength(101); // level 4 + the personal word
    expect(plan.later).toHaveLength(100);
    // 100 × 10.5/11 + 100 × 7.5/11 + 100 × 0.5/11 + 0.5 ≈ 168
    expect(plan.estimatedKnown).toBeGreaterThan(160);
    expect(plan.estimatedKnown).toBeLessThan(175);
  });
  it("bandFor thresholds", () => {
    expect(bandFor(0.95)).toBe("known");
    expect(bandFor(0.9)).toBe("triage");
    expect(bandFor(0.5)).toBe("triage");
    expect(bandFor(0.49)).toBe("later");
  });
});

describe("relevance", () => {
  it("tags topics from glosses and business categories", () => {
    expect(topicsFor("daughter", [])).toEqual(["family"]);
    expect(topicsFor("airport", [])).toEqual(["travel"]);
    expect(topicsFor("to negotiate a contract", [])).toEqual(["business"]);
    expect(topicsFor("to file", ["Advanced Business Chinese/Ch1"])).toEqual(["business"]);
    expect(topicsFor("spicy", [])).toEqual(["food"]);
    expect(topicsFor("nervous", [])).toEqual(["feelings"]);
    expect(topicsFor("theorem", [])).toEqual([]);
    expect(topicsFor("sonnet", [])).toEqual([]); // "son" must match whole words only
  });
  it("orders relevant and personal words first, then by level", () => {
    const cards: ParsedCard[] = [
      { simplified: "定理", pinyin: "", defnShort: "theorem", categories: ["HSK 3.0/Level 6"], hskLevel: 6 },
      { simplified: "女儿", pinyin: "", defnShort: "daughter", categories: ["HSK 3.0/Level 1"], hskLevel: 1 },
      { simplified: "口译", pinyin: "", defnShort: "interpreting", categories: ["Interpreting Ch 2"] },
      { simplified: "桌子", pinyin: "", defnShort: "table", categories: ["HSK 3.0/Level 1"], hskLevel: 1 },
    ];
    const ordered = orderTriage(buildPile(cards, () => undefined)).map((w) => w.zh);
    expect(ordered).toEqual(["女儿", "口译", "桌子", "定理"]);
    expect(relevanceScore(["family"], [], undefined)).toBe(4);
  });
  it("end summary counts queued cards", () => {
    expect(endSummary(100, ["right", "up", "left", "down", "left"]).queued).toBe(3);
  });
});
