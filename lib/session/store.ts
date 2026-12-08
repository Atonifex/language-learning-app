/**
 * Daily 15 persistence: the SessionPlan in db().sessions is the single source of truth
 * for "where am I?". The runner writes it (through localWrite, so it also syncs) after
 * every step and every meaningful sub-step, which is what makes "reload and land on the
 * same step" work (spec 6.2: "save state after every step; reopen exactly where he left
 * off").
 *
 * The transitions are pure functions (plan in → new plan out, never mutated) so the
 * resume logic is unit-tested without React; `persist` is the only writer.
 *
 * stepState layout: stepState[step.id] holds that step's own resume state (queue ids,
 * beat position, the Upgrade Report it fetched, drill position…), and
 * stepState[END_KEY] holds the end-of-session summary once it's computed.
 */
import { db, localWrite } from "@/lib/local/db";
import { SessionPlan } from "@/lib/schemas";
import { dayKey } from "@/lib/srs/fsrs";

export const END_KEY = "_end";

/** The study day a session belongs to (local, rolls over at 4 a.m. like the card scheduler). */
export function studyDay(now = new Date()): string {
  return dayKey(now);
}

export function isFinished(p: Pick<SessionPlan, "endedAt" | "currentStep" | "steps">): boolean {
  return !!p.endedAt || p.currentStep >= p.steps.length;
}

/** Per-step state, typed by the caller (each step component owns its shape). */
export function getStepState<T extends Record<string, unknown>>(p: SessionPlan, stepId: string): Partial<T> {
  const v = p.stepState[stepId];
  return v && typeof v === "object" ? (v as Partial<T>) : {};
}

/** Merge a patch into one step's state. */
export function withStepState(p: SessionPlan, stepId: string, patch: Record<string, unknown>): SessionPlan {
  return { ...p, stepState: { ...p.stepState, [stepId]: { ...getStepState(p, stepId), ...patch } } };
}

/** Mark the current step done (or skipped) and move to the next one. */
export function completeStep(p: SessionPlan, stepId: string, o: { skipped?: boolean; result?: Record<string, unknown> } = {}): SessionPlan {
  const i = p.steps.findIndex((s) => s.id === stepId);
  if (i < 0) return p;
  const steps = p.steps.map((s, k) => (k === i ? { ...s, done: true } : s));
  let next = withStepState({ ...p, steps }, stepId, { ...(o.result ?? {}), skipped: !!o.skipped, completedAt: new Date().toISOString() });
  // Advance past this step (and never backwards: completing an earlier step from a stale tab is harmless).
  next = { ...next, currentStep: Math.max(next.currentStep, i + 1) };
  return next;
}

/** Close the session: endedAt plus the foreground minutes for Progress. */
export function finishSession(p: SessionPlan, now = new Date()): SessionPlan {
  if (p.endedAt) return p;
  return { ...p, currentStep: p.steps.length, endedAt: now.toISOString() };
}

/** Add foreground time (the runner counts visible-tab time only). */
export function addActiveTime(p: SessionPlan, ms: number): SessionPlan {
  if (!(ms > 0)) return p;
  return { ...p, activeMs: Math.round((p.activeMs ?? 0) + ms) };
}

/** Minutes practised, preferring foreground time; falls back to the done steps' planned minutes. */
export function minutesPractised(p: Pick<SessionPlan, "activeMs" | "steps">): number {
  if (p.activeMs && p.activeMs > 0) return Math.round((p.activeMs / 60_000) * 10) / 10;
  return p.steps.filter((s) => s.done).reduce((n, s) => n + s.minutes, 0);
}

// ---- IndexedDB -------------------------------------------------------------------

export async function persist(p: SessionPlan): Promise<void> {
  // Validate before writing so a bug can never store a plan the runner can't reopen.
  await localWrite("sessions", SessionPlan.parse(p) as unknown as Record<string, unknown>);
}

export async function loadSession(id: string): Promise<SessionPlan | undefined> {
  const row = await db().sessions.get(id);
  if (!row) return undefined;
  const parsed = SessionPlan.safeParse(row);
  return parsed.success ? parsed.data : undefined;
}

/** Today's sessions, newest first. */
export async function sessionsForDay(day = studyDay()): Promise<SessionPlan[]> {
  const rows = await db().sessions.where("date").equals(day).toArray();
  return rows.flatMap((r) => {
    const p = SessionPlan.safeParse(r);
    return p.success ? [p.data] : [];
  }).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** The session to resume today, if one is unfinished. */
export async function resumableSession(now = new Date()): Promise<SessionPlan | undefined> {
  return (await sessionsForDay(studyDay(now))).find((s) => !isFinished(s));
}

/** The most recent finished session before today (for the Narrator's "last time…"). */
export async function lastFinishedSession(now = new Date()): Promise<SessionPlan | undefined> {
  const today = studyDay(now);
  const rows = await db().sessions.orderBy("startedAt").reverse().limit(30).toArray();
  for (const r of rows) {
    const p = SessionPlan.safeParse(r);
    if (p.success && p.data.endedAt && p.data.date <= today) return p.data;
  }
  return undefined;
}
