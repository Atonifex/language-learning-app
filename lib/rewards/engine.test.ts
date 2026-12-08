/** Rewards engine: XP, combos, double-XP windows, chest contents and the streak. */
import { describe, expect, it } from "vitest";
import { applyAnswer, initRewards, type RewardsState } from "./engine";
import { displayStreak, EMPTY_STREAK, recordPractice } from "./streak";
import { comboMultiplier, xpFor } from "./xp";

describe("xp", () => {
  it("rewards effort and combos", () => {
    expect(xpFor({ rating: 1, cardType: "recognition", combo: 0, doubleXp: false })).toBe(1);
    expect(xpFor({ rating: 3, cardType: "recognition", combo: 1, doubleXp: false })).toBe(10);
    expect(xpFor({ rating: 3, cardType: "say_it", combo: 10, doubleXp: true })).toBe(60);
    expect(comboMultiplier(4)).toBe(1);
    expect(comboMultiplier(5)).toBe(1.5);
    expect(comboMultiplier(25)).toBe(3);
  });
});

describe("applyAnswer", () => {
  const day = new Date(2026, 11, 7, 12);
  it("builds and resets combos", () => {
    let s = initRewards(1);
    for (let i = 0; i < 5; i++) s = applyAnswer(s, { rating: 3, cardType: "recognition", now: day }).state;
    expect(s.combo).toBe(5);
    s = applyAnswer(s, { rating: 1, cardType: "recognition", now: day }).state;
    expect(s.combo).toBe(0);
    expect(s.bestCombo).toBe(5);
  });

  it("fires a combo flash at milestones and a chest on schedule", () => {
    let s: RewardsState = initRewards(42);
    let chests = 0, comboFlashes = 0;
    for (let i = 0; i < 60; i++) {
      const r = applyAnswer(s, { rating: 3, cardType: "cloze", now: day });
      s = r.state;
      if (r.result.chest) chests++;
      comboFlashes += r.result.events.filter((e) => e.kind === "combo" && e.label.includes("in a row")).length;
    }
    expect(chests).toBeGreaterThanOrEqual(3);
    expect(comboFlashes).toBe(7); // milestones 5, 10, 20, 30, 40, 50, 60
  });

  it("a double-XP chest doubles the next answers", () => {
    const s: RewardsState = { ...initRewards(1), doubleXpLeft: 2 };
    const a = applyAnswer(s, { rating: 3, cardType: "recognition", now: day });
    expect(a.result.doubleXp).toBe(true);
    expect(a.state.doubleXpLeft).toBe(1);
  });

  it("tracks the daily goal", () => {
    let s = initRewards(9);
    let hit = false;
    for (let i = 0; i < 20; i++) {
      const r = applyAnswer(s, { rating: 3, cardType: "recognition", now: day });
      s = r.state;
      if (r.result.streakEvents.includes("goal_hit")) hit = true;
    }
    expect(hit).toBe(true);
    expect(s.streak.current).toBe(1);
  });
});

describe("streak", () => {
  it("extends on consecutive days and uses freezes for gaps, never guilt", () => {
    let s = recordPractice(EMPTY_STREAK, "2026-12-01", 10).state;
    s = recordPractice(s, "2026-12-02", 10).state;
    expect(s.current).toBe(2);
    const gap = recordPractice(s, "2026-12-05", 10); // missed 2 days, 2 freezes
    expect(gap.events).toContain("freeze_used");
    expect(gap.state.current).toBe(3);
    expect(gap.state.freezes).toBe(0);
    const back = recordPractice(gap.state, "2026-12-09", 10);
    expect(back.events).toContain("welcome_back");
    expect(back.state.current).toBe(1);
    expect(back.state.best).toBe(3);
  });
  it("earns a freeze every 7 days, capped", () => {
    let s = { ...EMPTY_STREAK, freezes: 2 };
    for (let d = 1; d <= 14; d++) s = recordPractice(s, `2026-11-${String(d).padStart(2, "0")}`, 10).state;
    expect(s.freezes).toBe(3);
  });
  it("display streak drops to 0 only when freezes can't cover the gap", () => {
    const s = { ...EMPTY_STREAK, current: 5, lastDay: "2026-12-01", freezes: 1 };
    expect(displayStreak(s, "2026-12-03")).toBe(5);
    expect(displayStreak(s, "2026-12-04")).toBe(0);
  });
});
