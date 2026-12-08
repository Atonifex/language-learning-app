/**
 * Daily goal ring and a light streak with freezes.
 *
 * Spec principle 2: engagement through story, not streak guilt. So:
 *  - The streak counts days with any practice (≥ 1 review), not days that hit the goal.
 *  - Missing a day spends a streak freeze automatically (start with 2, earn one per
 *    7-day run, hold at most 3). A gap longer than the freezes resets the count
 *    quietly; the message is "welcome back", never "you lost your streak".
 *  - The daily goal is an XP ring (default 120 XP ≈ 12 good reviews ≈ 3-4 minutes).
 */

export const DEFAULT_DAILY_GOAL = 120;
export const START_FREEZES = 2;
export const MAX_FREEZES = 3;
export const FREEZE_EVERY = 7;

export type StreakState = {
  current: number;
  best: number;
  freezes: number;
  lastDay?: string; // YYYY-MM-DD study day of the last practice
  todayXp: number;
  todayKey?: string;
  goal: number;
  goalHitDay?: string;
};

export const EMPTY_STREAK: StreakState = { current: 0, best: 0, freezes: START_FREEZES, todayXp: 0, goal: DEFAULT_DAILY_GOAL };

/** Whole days between two YYYY-MM-DD keys (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by!, bm! - 1, bd!) - Date.UTC(ay!, am! - 1, ad!)) / 86_400_000);
}

export type StreakUpdate = { state: StreakState; events: ("started" | "extended" | "freeze_used" | "welcome_back" | "freeze_earned" | "goal_hit")[] };

/** Record practice on `day` worth `xp`. Idempotent per day for the streak count. */
export function recordPractice(s: StreakState, day: string, xp: number): StreakUpdate {
  const events: StreakUpdate["events"] = [];
  let next: StreakState = { ...s };
  if (next.todayKey !== day) next = { ...next, todayKey: day, todayXp: 0 };

  if (next.lastDay !== day) {
    const gap = next.lastDay ? daysBetween(next.lastDay, day) : Infinity;
    if (gap === 1) {
      next.current += 1;
      events.push("extended");
    } else if (Number.isFinite(gap) && gap > 1 && gap - 1 <= next.freezes) {
      // Freezes cover the missed days; the streak continues.
      next.freezes -= gap - 1;
      next.current += 1;
      events.push("freeze_used");
    } else {
      if (next.lastDay) events.push("welcome_back");
      next.current = 1;
      events.push("started");
    }
    if (next.current > 0 && next.current % FREEZE_EVERY === 0 && next.freezes < MAX_FREEZES) {
      next.freezes += 1;
      events.push("freeze_earned");
    }
    next.best = Math.max(next.best, next.current);
    next.lastDay = day;
  }

  const before = next.todayXp;
  next.todayXp += xp;
  if (before < next.goal && next.todayXp >= next.goal && next.goalHitDay !== day) {
    next.goalHitDay = day;
    events.push("goal_hit");
  }
  return { state: next, events };
}

/** Today's progress toward the goal, 0..1, resetting on a new day. */
export function goalProgress(s: StreakState, today: string): number {
  if (s.todayKey !== today) return 0;
  return Math.min(1, s.todayXp / Math.max(1, s.goal));
}

/** Streak as displayed today: if he hasn't practised for longer than the freezes cover, show 0. */
export function displayStreak(s: StreakState, today: string): number {
  if (!s.lastDay) return 0;
  const gap = daysBetween(s.lastDay, today);
  return gap <= 1 + s.freezes ? s.current : 0;
}
