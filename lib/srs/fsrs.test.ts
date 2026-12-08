/** FSRS wrapper: state changes and due dates per rating, leech detection, load balancing. */
import { describe, expect, it } from "vitest";
import type { FsrsState, Rating } from "@/lib/schemas";
import { addDays, balanceDue, dayKey, fromState, intervalLabel, isLeech, LEECH_LAPSES, newState, previewDue, schedule, startOfStudyDay, toState } from "./fsrs";

const T0 = new Date("2026-12-07T10:00:00Z");
const mins = (a: Date, b: string) => (new Date(b).getTime() - a.getTime()) / 60_000;
const opts = { fuzz: false };

function graduate(): FsrsState {
  // New → Good (1m→10m step) → Good (graduates to Review).
  let s = newState(T0);
  s = schedule(s, 3, T0, opts).after;
  const t1 = new Date(s.due);
  s = schedule(s, 3, t1, opts).after;
  return s;
}

describe("new card ratings", () => {
  const s = newState(T0);
  it("starts New and due now", () => {
    expect(s.state).toBe(0);
    expect(s.due).toBe(T0.toISOString());
    expect(s.reps).toBe(0);
  });
  it.each([
    [1, 1, 1],
    [2, 1, 6],
    [3, 1, 10],
  ] as [Rating, number, number][])("rating %i → state %i, due in ~%i min", (rating, state, minutes) => {
    const { after } = schedule(s, rating, T0, opts);
    expect(after.state).toBe(state);
    expect(mins(T0, after.due)).toBeCloseTo(minutes, 0);
    expect(after.reps).toBe(1);
    expect(after.last_review).toBe(T0.toISOString());
  });
  it("Easy skips learning straight to Review, days out", () => {
    const { after } = schedule(s, 4, T0, opts);
    expect(after.state).toBe(2);
    expect(after.scheduled_days).toBeGreaterThanOrEqual(1);
  });
  it("orders intervals Again < Hard < Good < Easy", () => {
    const p = previewDue(s, T0);
    expect(p[1].getTime()).toBeLessThan(p[2].getTime());
    expect(p[2].getTime()).toBeLessThan(p[3].getTime());
    expect(p[3].getTime()).toBeLessThan(p[4].getTime());
  });
});

describe("review card", () => {
  const rev = graduate();
  it("graduates to Review with a multi-day interval", () => {
    expect(rev.state).toBe(2);
    expect(rev.scheduled_days).toBeGreaterThanOrEqual(1);
  });
  it("Again on a review card lapses into Relearning, due in 10 minutes", () => {
    const when = new Date(rev.due);
    const { after } = schedule(rev, 1, when, opts);
    expect(after.state).toBe(3);
    expect(after.lapses).toBe(1);
    expect(mins(when, after.due)).toBeCloseTo(10, 0);
    expect(after.stability).toBeLessThan(rev.stability);
  });
  it("Good grows the interval and stability", () => {
    const when = new Date(rev.due);
    const { after } = schedule(rev, 3, when, opts);
    expect(after.state).toBe(2);
    expect(after.scheduled_days).toBeGreaterThan(rev.scheduled_days);
    expect(after.stability).toBeGreaterThan(rev.stability);
  });
  it("higher retention target means shorter intervals", () => {
    const when = new Date(rev.due);
    const lo = schedule(rev, 3, when, { fuzz: false, retention: 0.8 }).after.scheduled_days;
    const hi = schedule(rev, 3, when, { fuzz: false, retention: 0.95 }).after.scheduled_days;
    expect(hi).toBeLessThan(lo);
  });
  it("round-trips through our JSON state", () => {
    expect(toState(fromState(rev))).toEqual(rev);
  });
});

describe("leeches", () => {
  it("flags the lapse that reaches 8 exactly once", () => {
    let s = graduate();
    let now = new Date(s.due);
    let flagged = 0;
    for (let i = 0; i < 10; i++) {
      const r = schedule(s, 1, now, opts); // lapse
      if (r.leechNow) flagged++;
      s = r.after;
      now = new Date(s.due);
      s = schedule(s, 3, now, opts).after; // relearn back to review
      now = new Date(s.due);
      if (i === LEECH_LAPSES - 1) expect(isLeech(s)).toBe(true);
      if (i === LEECH_LAPSES - 2) expect(isLeech(s)).toBe(false);
    }
    expect(flagged).toBe(1);
    expect(s.lapses).toBe(10);
  });
});

describe("load balancing", () => {
  const now = new Date("2026-12-07T12:00:00");
  const state: FsrsState = { ...graduate(), state: 2, scheduled_days: 20, elapsed_days: 5, due: addDays(now, 20).toISOString() };

  it("moves the review to the lightest day inside the fuzz window", () => {
    const light = dayKey(addDays(now, 21));
    const out = balanceDue(state, now, (d) => (d === light ? 0 : 50));
    expect(out.scheduled_days).toBe(21);
    expect(dayKey(new Date(out.due))).toBe(light);
  });
  it("never leaves the fuzz window", () => {
    const far = dayKey(addDays(now, 40));
    const out = balanceDue(state, now, (d) => (d === far ? 0 : 50));
    expect(Math.abs(out.scheduled_days - 20)).toBeLessThanOrEqual(3);
  });
  it("keeps the FSRS choice when loads are equal", () => {
    expect(balanceDue(state, now, () => 5)).toEqual(state);
  });
  it("leaves short intervals and learning cards alone", () => {
    const short = { ...state, scheduled_days: 2 };
    expect(balanceDue(short, now, () => 0)).toBe(short);
    const learning = { ...state, state: 1 };
    expect(balanceDue(learning, now, () => 0)).toBe(learning);
  });
});

describe("day helpers", () => {
  it("uses a 4 a.m. rollover", () => {
    expect(dayKey(new Date(2026, 11, 7, 3, 59))).toBe("2026-12-06");
    expect(dayKey(new Date(2026, 11, 7, 4, 0))).toBe("2026-12-07");
    expect(startOfStudyDay(new Date(2026, 11, 7, 2, 0)).getDate()).toBe(6);
  });
  it("labels intervals", () => {
    expect(intervalLabel(T0, new Date(T0.getTime() + 10 * 60_000))).toBe("10m");
    expect(intervalLabel(T0, addDays(T0, 3))).toBe("3d");
    expect(intervalLabel(T0, addDays(T0, 60))).toBe("2mo");
  });
});
