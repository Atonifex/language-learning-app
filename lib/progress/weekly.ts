/**
 * Weekly Report on the Progress page: the Feedback Engine's error-log aggregates
 * (lib/feedback/error-log weeklyAggregates) plus the practice numbers this page
 * already computed (minutes, sessions, accent trend), sent to POST
 * /api/feedback/weekly (layer 5). A 404 or network error returns a friendly
 * "not ready" result instead of breaking the page.
 */
import { getWeeklyReport, type WeeklyRequest } from "@/lib/feedback/client";
import { weeklyAggregates } from "@/lib/feedback/error-log";
import { ApiError } from "@/lib/client/api";
import type { WeeklyReport } from "@/lib/schemas";
import type { DayMinutes, TrendPoint } from "./stats";

export type WeeklyExtras = { minutes: DayMinutes[]; sessions: number; accent: TrendPoint[]; structures: string[]; partnerName?: string };

/** Merge the engine's aggregates with the page's numbers (pure, for tests). */
export function weeklyRequest(agg: Awaited<ReturnType<typeof weeklyAggregates>>, x: WeeklyExtras): WeeklyRequest {
  return {
    ...agg,
    lang: "zh",
    partnerName: x.partnerName,
    minutesPracticed: x.minutes.slice(-7).reduce((n, d) => n + d.minutes, 0),
    sessions: x.sessions,
    // Structures from this week's reports plus ones the dashboard found elsewhere.
    structuresUsed: [...new Set([...agg.structuresUsed, ...x.structures])].slice(0, 40),
    accent: x.accent.slice(-12).map((p) => ({ week: p.week, score: p.score })),
  };
}

export type WeeklyResult = { ok: true; report: WeeklyReport & { mock?: boolean } } | { ok: false; reason: "not_ready" | "offline" | "budget" | "error"; message: string };

export async function fetchWeeklyReport(x: WeeklyExtras): Promise<WeeklyResult> {
  try {
    return { ok: true, report: await getWeeklyReport(weeklyRequest(await weeklyAggregates(), x)) };
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 404 || err.status === 405) return { ok: false, reason: "not_ready", message: "The Weekly Report isn't switched on yet. Your stats above are up to date." };
      if (err.isOffline) return { ok: false, reason: "offline", message: "You're offline. The Weekly Report needs a connection." };
      if (err.isBudget) return { ok: false, reason: "budget", message: "Today's AI budget is used up. Try the report again tomorrow." };
    }
    return { ok: false, reason: "error", message: "The Weekly Report couldn't be written just now. Try again later." };
  }
}
