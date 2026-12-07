/**
 * XP and combo maths. XP is a light progress signal (spec principle 2: "use streaks
 * and XP lightly"), so the numbers are simple and the bigger dopamine moments come
 * from the variable chest schedule, not from grinding XP.
 *
 * - Base XP by rating: effortful recall earns more than an easy tap, and production
 *   cards (Say It, Pattern, Register) earn a bonus because they are harder and matter
 *   most for Ivan's main gap (output).
 * - Combo: consecutive correct answers. Multiplier steps at 5, 10 and 20 in a row.
 * - A wrong answer still earns 1 XP: showing up and trying is never worth zero.
 */
import type { CardType, Rating } from "@/lib/schemas";

export const BASE_XP: Record<Rating, number> = { 1: 1, 2: 6, 3: 10, 4: 12 };
export const TYPE_BONUS: Partial<Record<CardType, number>> = { say_it: 5, pattern: 6, register: 4, tone: 2, fast_speech: 3 };

export function comboMultiplier(combo: number): number {
  if (combo >= 20) return 3;
  if (combo >= 10) return 2;
  if (combo >= 5) return 1.5;
  return 1;
}

/** Combo milestones that trigger a combo flash. */
export function isComboMilestone(combo: number): boolean {
  return combo === 5 || combo === 10 || combo === 20 || (combo > 20 && combo % 10 === 0);
}

export function xpFor(a: { rating: Rating; cardType: CardType; combo: number; doubleXp: boolean; lucky?: boolean }): number {
  const correct = a.rating > 1;
  let xp = BASE_XP[a.rating] + (correct ? TYPE_BONUS[a.cardType] ?? 0 : 0);
  if (correct) xp *= comboMultiplier(a.combo);
  if (a.doubleXp) xp *= 2;
  if (a.lucky) xp += 15;
  return Math.round(xp);
}
