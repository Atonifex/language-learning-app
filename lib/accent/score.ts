/**
 * Accent score over time (spec 6.7). Each scored attempt stores its parts on the
 * attempt row (tone accuracy from our grader, Azure accuracy when live, an optional
 * LLM nativeness rating later); this module combines them into one 0-100 number and
 * buckets attempts into weeks for the trend chart on the Accent home.
 *
 * Why weekly: daily scores swing with which drill he did (neutral-tone drills score
 * lower than tone-1 words), while a week mixes enough items to show a real trend.
 */
import type { Attempt } from "@/lib/local/db";

export type ScoreParts = { tone?: number; azure?: number; nativeness?: number };

/** Weights when all three exist; missing parts are dropped and the rest renormalised. */
const WEIGHTS: Required<{ [K in keyof ScoreParts]: number }> = { tone: 0.45, azure: 0.4, nativeness: 0.15 };

export function accentScore(parts: ScoreParts): number | null {
  let sum = 0;
  let w = 0;
  for (const k of Object.keys(WEIGHTS) as (keyof ScoreParts)[]) {
    const v = parts[k];
    if (v === undefined || Number.isNaN(v)) continue;
    sum += WEIGHTS[k] * Math.max(0, Math.min(100, v));
    w += WEIGHTS[k];
  }
  return w > 0 ? Math.round(sum / w) : null;
}

/** Monday 00:00 (local time) of the week containing `d`, as YYYY-MM-DD. */
export function weekStart(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  const mm = String(x.getMonth() + 1).padStart(2, "0");
  const dd = String(x.getDate()).padStart(2, "0");
  return `${x.getFullYear()}-${mm}-${dd}`;
}

export type WeekPoint = { week: string; score: number | null; tone: number | null; azure: number | null; n: number };

/** Accent Lab attempts carry refs starting with "accent:". */
export function isAccentAttempt(a: Pick<Attempt, "ref" | "scores">): boolean {
  return Boolean(a.ref?.startsWith("accent:") && a.scores);
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/**
 * Last `weeks` weeks (oldest first), including empty weeks so the x-axis is honest.
 * A week's score is the mean of its attempts' accent scores.
 */
export function weeklySeries(attempts: Pick<Attempt, "ref" | "scores" | "createdAt">[], opts: { now?: Date; weeks?: number } = {}): WeekPoint[] {
  const now = opts.now ?? new Date();
  const weeks = opts.weeks ?? 8;
  const keys: string[] = [];
  for (let i = weeks - 1; i >= 0; i--) keys.push(weekStart(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7)));
  const buckets = new Map(keys.map((k) => [k, { score: [] as number[], tone: [] as number[], azure: [] as number[] }]));
  for (const a of attempts) {
    if (!isAccentAttempt(a)) continue;
    const b = buckets.get(weekStart(new Date(a.createdAt)));
    if (!b) continue;
    const s = a.scores!;
    const combined = s.accent ?? accentScore({ tone: s.tone, azure: s.azure, nativeness: s.nativeness });
    if (combined !== null && combined !== undefined) b.score.push(combined);
    if (s.tone !== undefined) b.tone.push(s.tone);
    if (s.azure !== undefined) b.azure.push(s.azure);
  }
  return keys.map((week) => {
    const b = buckets.get(week)!;
    return { week, score: avg(b.score), tone: avg(b.tone), azure: avg(b.azure), n: b.score.length };
  });
}

/** Change between the latest week with data and the one before it (for "↑ 4 this week"). */
export function trendDelta(series: WeekPoint[]): number | null {
  const withData = series.filter((p) => p.score !== null);
  if (withData.length < 2) return null;
  return withData[withData.length - 1]!.score! - withData[withData.length - 2]!.score!;
}
