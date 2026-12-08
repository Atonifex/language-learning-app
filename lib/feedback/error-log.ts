/**
 * The error log (spec 6.6 "Track whether each fix sticks"). Runs in the browser on the
 * local Dexie DB; rows sync to Supabase through localWrite.
 *
 * Every feedback result is stored in the `feedback` table, and each loggable item
 * (real errors and register notes, not upgrades or low-confidence suggestions) is
 * upserted into `errorLog` by a stable key: the pattern id, the sound id, or the
 * minimal-diff signature (lib/feedback/signature.ts), so 跑的很快 and 说的很好 count
 * as the same 的/得 habit.
 *
 * Status machine (pure functions below, unit-tested):
 *   active    the error happened recently
 *   improving ≥ 3 correct uses since the last error
 *   fixed     ≥ 6 correct uses AND ≥ 7 days since the last error
 *   any status → active again the moment the error recurs.
 * Why both a count and a time gap for "fixed": six right answers in one session can be
 * short-term memory; a week without the error is evidence it stuck.
 */
import { db, kvGet, kvSet, localWrite, newId, type StoredFeedback } from "@/lib/local/db";
import type { ErrorLogEntry, FeedbackItem } from "@/lib/schemas";
import { errorSignature, isLoggable, patternKey } from "./signature";

export const IMPROVING_AFTER_HITS = 3;
export const FIXED_AFTER_HITS = 6;
export const FIXED_AFTER_DAYS = 7;
const DAY_MS = 86_400_000;

type Status = ErrorLogEntry["status"];

/** Status from hits and time since the last error. Fixed is sticky until the error recurs. */
export function nextStatus(entry: Pick<ErrorLogEntry, "status" | "hitsSinceLastError" | "lastSeen">, now: Date): Status {
  if (entry.status === "fixed") return "fixed";
  const days = (now.getTime() - new Date(entry.lastSeen).getTime()) / DAY_MS;
  if (entry.hitsSinceLastError >= FIXED_AFTER_HITS && days >= FIXED_AFTER_DAYS) return "fixed";
  if (entry.hitsSinceLastError >= IMPROVING_AFTER_HITS) return "improving";
  return "active";
}

/** The error happened (again): count it, reset the streak, back to active. */
export function applyError(prev: ErrorLogEntry | undefined, item: FeedbackItem, now: Date, source: ErrorLogEntry["source"] = "engine"): ErrorLogEntry {
  return {
    id: prev?.id ?? newId("err"),
    errorType: item.category,
    key: prev?.key ?? errorSignature(item),
    example: item.original,
    correction: item.natural || item.corrected,
    count: (prev?.count ?? 0) + 1,
    hitsSinceLastError: 0,
    lastSeen: now.toISOString(),
    status: "active",
    source: prev?.source ?? source,
  };
}

/** A correct use of the thing he used to get wrong. */
export function applySuccess(prev: ErrorLogEntry, now: Date): ErrorLogEntry {
  const next = { ...prev, hitsSinceLastError: prev.hitsSinceLastError + 1 };
  return { ...next, status: nextStatus(next, now) };
}

// ---------------------------------------------------------------------------
// Status-change history (small, in kv) so the Weekly Report can say what was fixed
// THIS week without adding a column to the synced schema.
// ---------------------------------------------------------------------------

export type StatusEvent = { key: string; from: Status | "new"; to: Status; at: string };
const EVENTS_KEY = "errorLogEvents";
const MAX_EVENTS = 300;

async function logEvents(events: StatusEvent[]) {
  if (events.length === 0) return;
  const prev = await kvGet<StatusEvent[]>(EVENTS_KEY, []);
  await kvSet(EVENTS_KEY, [...prev, ...events].slice(-MAX_EVENTS));
}

export function statusEvents(): Promise<StatusEvent[]> {
  return kvGet<StatusEvent[]>(EVENTS_KEY, []);
}

// ---------------------------------------------------------------------------
// DB operations
// ---------------------------------------------------------------------------

export type RecordContext = {
  level: StoredFeedback["level"];
  /** The full feedback result (TurnFeedback, UpgradeReport…) to keep in the feedback table. */
  data?: unknown;
  attemptId?: string;
  source?: ErrorLogEntry["source"];
  now?: Date;
};

/**
 * Store a feedback result and upsert its loggable items into the error log.
 * Returns the error-log entries that changed.
 */
export async function recordFeedback(items: FeedbackItem[], ctx: RecordContext): Promise<ErrorLogEntry[]> {
  const now = ctx.now ?? new Date();
  if (ctx.data !== undefined) {
    const row: StoredFeedback = { id: newId("fb"), attemptId: ctx.attemptId, level: ctx.level, data: ctx.data, shownAt: now.toISOString() };
    await localWrite("feedback", row);
  }
  const byKey = new Map<string, FeedbackItem>();
  for (const it of items.filter(isLoggable)) byKey.set(errorSignature(it), it); // one bump per key per result
  if (byKey.size === 0) return [];

  const table = db().errorLog;
  const existing = await table.where("key").anyOf([...byKey.keys()]).toArray();
  const prevByKey = new Map(existing.map((e) => [e.key, e]));
  const updated: ErrorLogEntry[] = [];
  const events: StatusEvent[] = [];
  for (const [key, it] of byKey) {
    const prev = prevByKey.get(key);
    const next = applyError(prev, it, now, ctx.source);
    updated.push(next);
    if (!prev || prev.status !== "active") events.push({ key, from: prev?.status ?? "new", to: "active", at: now.toISOString() });
  }
  await localWrite("errorLog", updated);
  await logEvents(events);
  return updated;
}

/** Record a correct use of a logged error key. Unknown keys are ignored (nothing to fix). */
export async function recordSuccess(key: string, now = new Date()): Promise<ErrorLogEntry | null> {
  const prev = await db().errorLog.where("key").equals(key).first();
  if (!prev) return null;
  const next = applySuccess(prev, now);
  await localWrite("errorLog", next);
  if (next.status !== prev.status) await logEvents([{ key, from: prev.status, to: next.status, at: now.toISOString() }]);
  return next;
}

/** Convenience for callers that know which curriculum patterns he just used correctly. */
export async function recordPatternSuccesses(patternIds: string[], now = new Date()): Promise<void> {
  for (const id of new Set(patternIds)) await recordSuccess(patternKey(id), now);
}

const STATUS_RANK: Record<Status, number> = { active: 0, improving: 1, fixed: 2 };

/**
 * The n weakest points for the session planner and the Narrator: active before
 * improving (fixed excluded), then most frequent, then most recent.
 */
export async function topWeakPoints(n = 5): Promise<ErrorLogEntry[]> {
  const all = await db().errorLog.where("status").anyOf(["active", "improving"]).toArray();
  return all
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, n);
}

const ref = (e: ErrorLogEntry) => ({ key: e.key, errorType: e.errorType, example: e.example.slice(0, 200), correction: e.correction?.slice(0, 200), count: e.count });

/**
 * Aggregates for the Weekly Report request (lib/feedback/client getWeeklyReport):
 * what got fixed or started improving this week, what is still active, and which
 * structures he used in this week's Upgrade Reports.
 */
export async function weeklyAggregates(now = new Date()) {
  const since = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const events = (await statusEvents()).filter((e) => e.at >= since);
  const fixedKeys = new Set(events.filter((e) => e.to === "fixed").map((e) => e.key));
  const improvingKeys = new Set(events.filter((e) => e.to === "improving").map((e) => e.key));
  const all = await db().errorLog.toArray();
  const reports = await db().feedback.where("shownAt").aboveOrEqual(since).filter((f) => f.level === "report").toArray();
  const structures = new Set<string>();
  for (const r of reports) {
    const used = (r.data as { structuresUsed?: unknown } | null)?.structuresUsed;
    if (Array.isArray(used)) for (const s of used) if (typeof s === "string") structures.add(s);
  }
  const monday = new Date(now);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return {
    weekOf: monday.toISOString().slice(0, 10),
    errorsFixed: all.filter((e) => e.status === "fixed" && fixedKeys.has(e.key)).slice(0, 20).map(ref),
    errorsImproving: all.filter((e) => e.status === "improving" && improvingKeys.has(e.key)).slice(0, 20).map(ref),
    errorsActive: all.filter((e) => e.status === "active").sort((a, b) => b.count - a.count).slice(0, 20).map(ref),
    structuresUsed: [...structures].slice(0, 40),
  };
}
