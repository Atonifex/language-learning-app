/**
 * Progress dashboard computations (spec 6.11). Pure functions over plain arrays from
 * IndexedDB, so they are unit-tested without a browser and the page just renders the
 * numbers. Each function answers one question Ivan asks of his progress:
 * how many words do I know, which structures do I now use on my own, is my accent
 * improving, how much did I practise, how far am I in each story.
 */
import type { ErrorLogEntry, LearnerModel, SessionPlan, SkillScores } from "@/lib/schemas";
import type { Attempt, LexiconEntry, StoryRun } from "@/lib/local/db";
import { localDate } from "./lifehooks";

// ─── Skills radar ────────────────────────────────────────────────────────────

export const SKILL_ORDER: (keyof SkillScores)[] = ["listening", "reading", "speaking", "accent", "register", "fluency", "complexity"];

export const SKILL_LABEL: Record<keyof SkillScores, string> = {
  listening: "Listening", reading: "Reading", speaking: "Speaking", accent: "Accent",
  register: "Register", fluency: "Fluency", complexity: "Complexity",
};

export type RadarPoint = { skill: keyof SkillScores; value: number; x: number; y: number; labelX: number; labelY: number };

/**
 * Polygon points for an SVG radar chart centred at (cx, cy). Axis 0 points straight
 * up and the rest go clockwise; values are clamped to 0..100.
 */
export function radarPoints(scores: SkillScores, cx: number, cy: number, radius: number, labelGap = 18): RadarPoint[] {
  return SKILL_ORDER.map((skill, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / SKILL_ORDER.length;
    const value = Math.max(0, Math.min(100, scores[skill]));
    const r = (value / 100) * radius;
    return {
      skill,
      value,
      x: round(cx + r * Math.cos(angle)),
      y: round(cy + r * Math.sin(angle)),
      labelX: round(cx + (radius + labelGap) * Math.cos(angle)),
      labelY: round(cy + (radius + labelGap) * Math.sin(angle)),
    };
  });
}

/** Ring polygon at a fraction of the radius (grid lines at 25/50/75/100). */
export function radarRing(fraction: number, cx: number, cy: number, radius: number): string {
  return SKILL_ORDER.map((_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / SKILL_ORDER.length;
    return `${round(cx + radius * fraction * Math.cos(angle))},${round(cy + radius * fraction * Math.sin(angle))}`;
  }).join(" ");
}

function round(n: number) { return Math.round(n * 10) / 10; }

// ─── Words ───────────────────────────────────────────────────────────────────

export type WordCounts = { known: number; learning: number; byHsk: Record<string, number> };

/** Known and learning counts from the lexicon; known words broken down by HSK level. */
export function wordCounts(lexicon: Pick<LexiconEntry, "status" | "hsk">[]): WordCounts {
  const byHsk: Record<string, number> = {};
  let known = 0;
  let learning = 0;
  for (const w of lexicon) {
    if (w.status === "known") {
      known++;
      const k = w.hsk ? (w.hsk >= 7 ? "7-9" : String(w.hsk)) : "other";
      byHsk[k] = (byHsk[k] ?? 0) + 1;
    } else if (w.status === "learning") learning++;
  }
  return { known, learning, byHsk };
}

// ─── Structures used unprompted ──────────────────────────────────────────────

/**
 * Pattern ids Ivan has used on his own: the learner model's `structuresUsed` (filled
 * by Upgrade Reports from free speech) plus error-log patterns he has since used
 * correctly (hitsSinceLastError > 0 and no longer "active").
 */
export function structuresUsed(learner: Pick<LearnerModel, "structuresUsed">, errorLog: Pick<ErrorLogEntry, "key" | "status" | "hitsSinceLastError" | "errorType">[], knownPatternIds?: ReadonlySet<string>): string[] {
  const out = new Set(learner.structuresUsed);
  for (const e of errorLog) {
    // Error-log keys for curriculum patterns are namespaced "pattern:<id>" (lib/feedback/signature).
    const id = e.key.startsWith("pattern:") ? e.key.slice("pattern:".length) : e.key;
    const isPattern = knownPatternIds ? knownPatternIds.has(id) : e.key.startsWith("pattern:") || e.errorType === "grammar" || e.errorType === "complexity";
    if (isPattern && e.status !== "active" && e.hitsSinceLastError > 0) out.add(id);
  }
  return [...out].sort();
}

// ─── Accent trend ────────────────────────────────────────────────────────────

export type TrendPoint = { week: string; score: number; n: number };

/** Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
export function weekStart(d: Date): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow);
  return x.toISOString().slice(0, 10);
}

/** The pronunciation score of an attempt: overall, else accuracy, else undefined. */
export function attemptAccentScore(a: Pick<Attempt, "scores">): number | undefined {
  const s = a.scores;
  if (!s) return undefined;
  const v = s.overall ?? s.accuracy ?? s.pronunciation;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Weekly average pronunciation score for the last `weeks` weeks that have data. */
export function accentTrend(attempts: Pick<Attempt, "scores" | "createdAt">[], weeks = 8, now = new Date()): TrendPoint[] {
  const cutoff = new Date(now.getTime() - weeks * 7 * 86_400_000);
  const buckets = new Map<string, { sum: number; n: number }>();
  for (const a of attempts) {
    const score = attemptAccentScore(a);
    const t = new Date(a.createdAt);
    if (score === undefined || Number.isNaN(t.getTime()) || t < cutoff) continue;
    const w = weekStart(t);
    const b = buckets.get(w) ?? { sum: 0, n: 0 };
    b.sum += score; b.n++;
    buckets.set(w, b);
  }
  return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, b]) => ({ week, score: Math.round(b.sum / b.n), n: b.n }));
}

/** Plain-English summary of the trend for the card subtitle. */
export function describeTrend(points: TrendPoint[]): string {
  if (points.length === 0) return "No scored speaking yet. Try a drill in the Accent Lab.";
  if (points.length === 1) return `This week: ${points[0]!.score}/100. One more week of data shows the trend.`;
  const first = points[0]!.score;
  const last = points[points.length - 1]!.score;
  const d = last - first;
  if (Math.abs(d) < 3) return `Steady around ${last}/100.`;
  return d > 0 ? `Up ${d} points since ${points[0]!.week}.` : `Down ${-d} points since ${points[0]!.week}: worth a few tone drills.`;
}

// ─── Minutes per day ─────────────────────────────────────────────────────────

/**
 * Minutes actually practised in one session: wall-clock time when it ended (capped
 * at 60 so a session left open overnight doesn't count), otherwise the planned
 * minutes of the steps completed so far.
 */
export function sessionMinutes(s: Pick<SessionPlan, "startedAt" | "endedAt" | "steps"> & { activeMs?: number }): number {
  // Foreground time is the honest number: a session paused overnight must not count
  // as 60 minutes of study. The runner records it as activeMs.
  if (typeof s.activeMs === "number" && s.activeMs > 0) return Math.min(60, Math.round((s.activeMs / 60_000) * 10) / 10);
  if (s.endedAt) {
    const m = (Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000;
    if (Number.isFinite(m) && m > 0) return Math.min(60, Math.round(m * 10) / 10);
  }
  return s.steps.filter((x) => x.done).reduce((n, x) => n + x.minutes, 0);
}

export type DayMinutes = { date: string; minutes: number };

/** Minutes per day for the last `days` days (oldest first), zero-filled. */
export function minutesPerDay(sessions: (Pick<SessionPlan, "date" | "startedAt" | "endedAt" | "steps"> & { activeMs?: number })[], days = 14, now = new Date()): DayMinutes[] {
  const totals = new Map<string, number>();
  for (const s of sessions) totals.set(s.date, (totals.get(s.date) ?? 0) + sessionMinutes(s));
  const out: DayMinutes[] = [];
  for (let i = days - 1; i >= 0; i--) {
    // session.date is the LOCAL study day, so the axis must be local days too (a UTC
    // date would shift evening sessions in the Americas onto the next day).
    const day = new Date(now);
    day.setDate(day.getDate() - i);
    const d = localDate(day);
    out.push({ date: d, minutes: Math.round(totals.get(d) ?? 0) });
  }
  return out;
}

/** Consecutive days (ending today or yesterday) with any practice. */
export function currentStreak(days: DayMinutes[]): number {
  let i = days.length - 1;
  if (i >= 0 && days[i]!.minutes === 0) i--; // today not done yet doesn't break the streak
  let n = 0;
  for (; i >= 0 && days[i]!.minutes > 0; i--) n++;
  return n;
}

// ─── Story progress ──────────────────────────────────────────────────────────

export type StoryProgressRow = { slug: string; title: string; done: number; total: number; fraction: number; current?: string };

export function storyProgressRows(runs: Pick<StoryRun, "storySlug" | "completedChapters" | "chapterId" | "outcome">[], stories: { slug: string; title: string; chapterCount: number }[]): StoryProgressRow[] {
  return runs
    .map((r) => {
      const s = stories.find((x) => x.slug === r.storySlug);
      const total = s?.chapterCount ?? Math.max(1, r.completedChapters.length);
      const done = r.outcome === "complete" ? total : Math.min(total, r.completedChapters.length);
      return { slug: r.storySlug, title: s?.title ?? r.storySlug, done, total, fraction: total ? done / total : 0, current: r.chapterId };
    })
    .sort((a, b) => b.fraction - a.fraction);
}
