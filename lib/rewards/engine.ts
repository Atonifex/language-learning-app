/**
 * Rewards engine: combines XP, combos, the variable-ratio chest schedule, double-XP
 * windows and the daily goal/streak into one call per answer.
 *
 * `applyAnswer` is pure (state in → state + result out) and unit-tested; `rewardAnswer`
 * persists the state in IndexedDB (kv "rewards:v1") and fires the visual events through
 * useUi().reward(...), which <RewardLayer/> renders.
 */
import { kvGet, kvSet } from "@/lib/local/db";
import { dayKey } from "@/lib/srs/fsrs";
import type { CardType, Rating } from "@/lib/schemas";
import type { RewardEvent } from "@/lib/store/ui";
import { chestContent, type ChestContent } from "./bonus";
import { initSchedule, Rng, tick, type ScheduleState } from "./schedule";
import { displayStreak, EMPTY_STREAK, goalProgress, recordPractice, type StreakState, type StreakUpdate } from "./streak";
import { comboMultiplier, isComboMilestone, xpFor } from "./xp";

export const REWARDS_KEY = "rewards:v1";

export type RewardsState = {
  schedule: ScheduleState;
  combo: number;
  bestCombo: number;
  totalXp: number;
  doubleXpLeft: number; // answers left in the current double-XP window
  streak: StreakState;
};

export function initRewards(seed = 0x5eed): RewardsState {
  return { schedule: initSchedule(seed), combo: 0, bestCombo: 0, totalXp: 0, doubleXpLeft: 0, streak: EMPTY_STREAK };
}

export type AnswerInput = { rating: Rating; cardType: CardType; now?: Date };

export type AnswerResult = {
  xp: number;
  combo: number;
  multiplier: number;
  doubleXp: boolean;
  lucky: boolean;
  chest?: ChestContent;
  streakEvents: StreakUpdate["events"];
  goalProgress: number;
  /** Visual events for the reward layer, in order. */
  events: Omit<RewardEvent, "id">[];
};

export function applyAnswer(s: RewardsState, a: AnswerInput): { state: RewardsState; result: AnswerResult } {
  const correct = a.rating > 1;
  const combo = correct ? s.combo + 1 : 0;
  const doubleXp = s.doubleXpLeft > 0;
  const t = tick(s.schedule, correct);
  const xp = xpFor({ rating: a.rating, cardType: a.cardType, combo, doubleXp, lucky: t.lucky });

  let chest: ChestContent | undefined;
  let doubleXpLeft = Math.max(0, s.doubleXpLeft - 1);
  let schedule = t.state;
  if (t.chest) {
    const rng = new Rng(schedule.rng);
    chest = chestContent(t.chest, rng);
    schedule = { ...schedule, rng: rng.state };
    if (chest.kind === "double_xp") doubleXpLeft = chest.cards;
  }

  const day = dayKey(a.now ?? new Date());
  const st = recordPractice(s.streak, day, xp);

  const events: Omit<RewardEvent, "id">[] = [];
  if (correct) events.push({ kind: "xp", label: `+${xp} XP`, amount: xp });
  if (t.lucky) events.push({ kind: "combo", label: "Lucky! +15 XP" });
  if (correct && isComboMilestone(combo)) events.push({ kind: "combo", label: `${combo} in a row! ×${comboMultiplier(combo)}` });
  if (chest) events.push({ kind: "chest", label: chest.title });
  if (st.events.includes("goal_hit")) events.push({ kind: "streak", label: "Daily goal reached!" });
  if (st.events.includes("freeze_earned")) events.push({ kind: "combo", label: "Streak freeze earned ❄️" });

  const state: RewardsState = {
    schedule,
    combo,
    bestCombo: Math.max(s.bestCombo, combo),
    totalXp: s.totalXp + xp,
    doubleXpLeft,
    streak: st.state,
  };
  return { state, result: { xp, combo, multiplier: comboMultiplier(combo), doubleXp, lucky: t.lucky, chest, streakEvents: st.events, goalProgress: goalProgress(st.state, day), events } };
}

// ---------------------------------------------------------------- persistence

let cache: RewardsState | null = null;

export async function loadRewards(): Promise<RewardsState> {
  if (cache) return cache;
  // Seed from the clock on first run so every install gets its own sequence.
  const stored = await kvGet<RewardsState | null>(REWARDS_KEY, null);
  cache = stored ?? initRewards(Date.now() >>> 0);
  return cache;
}

/** Process one answer: persist, and fire visuals through the given callback (useUi().reward). */
export async function rewardAnswer(a: AnswerInput, fire?: (e: Omit<RewardEvent, "id">) => void): Promise<AnswerResult> {
  const s = await loadRewards();
  const { state, result } = applyAnswer(s, a);
  cache = state;
  await kvSet(REWARDS_KEY, state);
  if (fire) for (const e of result.events) fire(e);
  return result;
}

/**
 * Bonus XP outside card answers (finishing a Daily 15, a story chapter...). Counts
 * toward the daily ring and streak like answer XP. Returns the streak events
 * ("goal_hit", "freeze_earned") so the caller can celebrate them.
 */
export async function rewardBonus(xp: number, now: Date = new Date()): Promise<{ events: string[] }> {
  const s = await loadRewards();
  const up = recordPractice(s.streak, dayKey(now), xp);
  cache = { ...s, streak: up.state, totalXp: s.totalXp + xp };
  await kvSet(REWARDS_KEY, cache);
  return { events: [...up.events] };
}

/** Combo is per session: reset it when a session starts. */
export async function resetCombo(): Promise<void> {
  const s = await loadRewards();
  cache = { ...s, combo: 0 };
  await kvSet(REWARDS_KEY, cache);
}

export async function rewardsSnapshot(now: Date = new Date()) {
  const s = await loadRewards();
  const today = dayKey(now);
  return {
    totalXp: s.totalXp,
    todayXp: s.streak.todayKey === today ? s.streak.todayXp : 0,
    goal: s.streak.goal,
    progress: goalProgress(s.streak, today),
    streak: displayStreak(s.streak, today),
    freezes: s.streak.freezes,
    bestCombo: s.bestCombo,
    doubleXpLeft: s.doubleXpLeft,
  };
}

/** Test hook. */
export function _resetRewardsCache() {
  cache = null;
}
