/** Same-session relearning: Again returns 3-5 cards later; learning steps return at the end. */
import { describe, expect, it } from "vitest";
import { MAX_RETURNS, ReviewSession } from "./session";

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `c${i}`, item: i }));

describe("ReviewSession", () => {
  it("brings an Again card back 3-5 positions later", () => {
    for (const r of [0, 0.5, 0.99]) {
      const s = new ReviewSession(items(10), () => r);
      const pos = s.answer(1);
      expect(pos).toBeGreaterThanOrEqual(3);
      expect(pos).toBeLessThanOrEqual(5);
      expect(s.remaining).toBe(10);
    }
  });
  it("removes Good cards that are due later than the session window", () => {
    const s = new ReviewSession(items(3));
    const now = Date.now();
    expect(s.answer(3, now + 86_400_000, now)).toBe(-1);
    expect(s.remaining).toBe(2);
  });
  it("re-queues learning cards due within 15 minutes at the end", () => {
    const s = new ReviewSession(items(3));
    const now = Date.now();
    expect(s.answer(3, now + 10 * 60_000, now)).toBe(2);
    expect(s.current?.key).toBe("c1");
  });
  it("puts an Again card at the end when the queue is short", () => {
    const s = new ReviewSession(items(2), () => 0);
    expect(s.answer(1)).toBe(1);
  });
  it("caps returns per card so a session always ends", () => {
    const s = new ReviewSession(items(1));
    let guard = 0;
    while (!s.isDone && guard++ < 20) s.answer(1);
    expect(s.isDone).toBe(true);
    expect(s.done).toBe(MAX_RETURNS + 1);
    expect(s.again).toBe(MAX_RETURNS + 1);
  });
  it("tracks progress", () => {
    const s = new ReviewSession(items(4));
    s.answer(3); s.answer(3);
    expect(s.progress).toBeCloseTo(0.5);
  });
});
