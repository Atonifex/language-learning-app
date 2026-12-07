/**
 * Completion rewards for the Daily 15. XP stays light (design principle 2): a small
 * bonus for finishing, more for the steps actually done rather than skipped, and the
 * practice counts toward the daily ring and streak even on a day with no cards.
 *
 * The rewards engine (lib/rewards/engine.ts) only exposes per-answer rewards, so this
 * updates its persisted state through `loadRewards()` + `recordPractice()`. Why in
 * place: `loadRewards()` returns the engine's live in-memory cache object, so updating
 * that object keeps the engine's cache and IndexedDB consistent without a reload.
 * TODO(M1): replace with an engine-level `rewardBonus(xp)` when one exists.
 */
import { kvSet } from "@/lib/local/db";
import { loadRewards, REWARDS_KEY } from "@/lib/rewards/engine";
import { recordPractice } from "@/lib/rewards/streak";
import { dayKey } from "@/lib/srs/fsrs";
import type { SessionPlan } from "@/lib/schemas";
import type { RewardEvent } from "@/lib/store/ui";

export const COMPLETION_XP = 20;
export const STEP_XP = 10;

/** XP for a finished session (pure): skipped steps earn nothing. */
export function sessionXp(p: Pick<SessionPlan, "steps" | "stepState">): number {
  const done = p.steps.filter((s) => s.done && !(p.stepState[s.id] as { skipped?: boolean } | undefined)?.skipped).length;
  return done === 0 ? 0 : COMPLETION_XP + STEP_XP * done;
}

export async function grantSessionRewards(p: SessionPlan, fire?: (e: Omit<RewardEvent, "id">) => void, now = new Date()): Promise<{ xp: number; goalHit: boolean }> {
  const xp = sessionXp(p);
  if (xp === 0) return { xp, goalHit: false };
  const s = await loadRewards();
  const up = recordPractice(s.streak, dayKey(now), xp);
  s.streak = up.state;
  s.totalXp += xp;
  await kvSet(REWARDS_KEY, s);
  const goalHit = up.events.includes("goal_hit");
  fire?.({ kind: "confetti", label: "Daily 15 complete" });
  fire?.({ kind: "xp", label: `+${xp} XP`, amount: xp });
  if (goalHit) fire?.({ kind: "streak", label: "Daily goal reached!" });
  if (up.events.includes("freeze_earned")) fire?.({ kind: "combo", label: "Streak freeze earned ❄️" });
  return { xp, goalHit };
}
