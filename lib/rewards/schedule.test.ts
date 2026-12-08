/** Variable-ratio schedule statistics: variable, bounded, mean ≈ 12, deterministic with a seed. */
import { describe, expect, it } from "vitest";
import { CHEST_WEIGHTS, drawGap, initSchedule, MAX_GAP, MIN_GAP, Rng, tick, type ChestKind } from "./schedule";

describe("drawGap", () => {
  const rng = new Rng(12345);
  const gaps = Array.from({ length: 20000 }, () => drawGap(rng));
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const variance = gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length;

  it("is bounded", () => {
    expect(Math.min(...gaps)).toBe(MIN_GAP);
    expect(Math.max(...gaps)).toBe(MAX_GAP);
  });
  it("has mean ≈ 12", () => {
    expect(mean).toBeGreaterThan(11.7);
    expect(mean).toBeLessThan(12.3);
  });
  it("is genuinely variable (not a fixed ratio)", () => {
    expect(Math.sqrt(variance)).toBeGreaterThan(2.5);
    expect(new Set(gaps).size).toBe(MAX_GAP - MIN_GAP + 1);
  });
  it("is triangular: the middle is more common than the edges", () => {
    const count = (v: number) => gaps.filter((g) => g === v).length;
    expect(count(12)).toBeGreaterThan(count(MIN_GAP) * 3);
    expect(count(12)).toBeGreaterThan(count(MAX_GAP) * 3);
  });
});

describe("tick", () => {
  function run(seed: number, answers: boolean[]) {
    let s = initSchedule(seed);
    const chests: { at: number; kind: ChestKind }[] = [];
    answers.forEach((c, i) => {
      const t = tick(s, c);
      s = t.state;
      if (t.chest) chests.push({ at: i, kind: t.chest });
    });
    return chests;
  }

  it("is deterministic for a seed and differs across seeds", () => {
    const answers = Array.from({ length: 500 }, () => true);
    expect(run(7, answers)).toEqual(run(7, answers));
    expect(run(7, answers)).not.toEqual(run(8, answers));
  });

  it("opens about one chest per 12 correct answers, never closer than MIN_GAP", () => {
    const chests = run(99, Array.from({ length: 12000 }, () => true));
    expect(chests.length).toBeGreaterThan(900);
    expect(chests.length).toBeLessThan(1100);
    for (let i = 1; i < chests.length; i++) {
      const gap = chests[i]!.at - chests[i - 1]!.at;
      expect(gap).toBeGreaterThanOrEqual(MIN_GAP);
      expect(gap).toBeLessThanOrEqual(MAX_GAP);
    }
  });

  it("only correct answers advance the schedule", () => {
    expect(run(3, Array.from({ length: 200 }, () => false))).toHaveLength(0);
  });

  it("draws chest kinds roughly by their weights", () => {
    const chests = run(5, Array.from({ length: 30000 }, () => true));
    const share = (k: ChestKind) => chests.filter((c) => c.kind === k).length / chests.length;
    for (const [k, w] of Object.entries(CHEST_WEIGHTS) as [ChestKind, number][]) expect(Math.abs(share(k) - w / 100)).toBeLessThan(0.05);
  });
});
