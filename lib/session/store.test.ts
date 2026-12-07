/** Resume logic: a plan's currentStep and stepState survive a round-trip through Dexie. */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db } from "@/lib/local/db";
import type { SessionPlan } from "@/lib/schemas";
import { addActiveTime, completeStep, finishSession, getStepState, isFinished, lastFinishedSession, loadSession, minutesPractised, persist, resumableSession, studyDay, withStepState } from "./store";

let n = 0;
beforeEach(() => { _useTestDb(`session-store-${++n}`); });

const NOW = new Date("2026-12-07T15:00:00");

function plan(id = "s1", over: Partial<SessionPlan> = {}): SessionPlan {
  return {
    id, date: studyDay(NOW), minutes: 15, mood: "ok", currentStep: 0, stepState: {}, startedAt: NOW.toISOString(),
    steps: [
      { id: "warmup_review-1", kind: "warmup_review", minutes: 4, title: "Warm-up", payload: { minutes: 4 }, done: false },
      { id: "story_beat-2", kind: "story_beat", minutes: 7, title: "Story", payload: {}, done: false },
      { id: "accent_drill-3", kind: "accent_drill", minutes: 2, title: "Accent", payload: {}, done: false },
    ],
    ...over,
  };
}

describe("session store", () => {
  it("round-trips currentStep and per-step state through IndexedDB", async () => {
    let p = plan();
    p = withStepState(p, "warmup_review-1", { cardIds: ["c1", "c2"], startedAt: "t0" });
    await persist(p);
    p = completeStep(p, "warmup_review-1", { result: { reviewed: 2 } });
    p = withStepState(p, "story_beat-2", { segment: { chapterId: "ch-1-1", from: 0, to: 7 }, beatIndex: 4, extraIndex: 0 });
    await persist(p);

    // "Reload": read it back fresh, as the runner does on mount.
    const back = await resumableSession(NOW);
    expect(back?.id).toBe("s1");
    expect(back!.currentStep).toBe(1);
    expect(back!.steps[0]!.done).toBe(true);
    expect(getStepState(back!, "warmup_review-1")).toMatchObject({ cardIds: ["c1", "c2"], reviewed: 2, skipped: false });
    expect(getStepState<{ beatIndex: number }>(back!, "story_beat-2").beatIndex).toBe(4);
    // Every write was also queued for sync.
    expect(await db().syncQueue.where("table").equals("sessions").count()).toBe(2);
  });

  it("skipping a step marks it done and moves on", () => {
    const p = completeStep(plan(), "warmup_review-1", { skipped: true });
    expect(p.currentStep).toBe(1);
    expect(getStepState(p, "warmup_review-1").skipped).toBe(true);
  });

  it("completing a stale earlier step never moves the session backwards", () => {
    let p = completeStep(plan(), "warmup_review-1");
    p = completeStep(p, "story_beat-2");
    p = completeStep(p, "warmup_review-1");
    expect(p.currentStep).toBe(2);
  });

  it("a finished session is not resumable; the latest unfinished one is", async () => {
    await persist(finishSession(completeStep(plan("old"), "warmup_review-1"), NOW));
    expect(await resumableSession(NOW)).toBeUndefined();
    await persist(plan("new", { startedAt: new Date(NOW.getTime() + 60_000).toISOString() }));
    expect((await resumableSession(NOW))?.id).toBe("new");
    expect((await lastFinishedSession(NOW))?.id).toBe("old");
  });

  it("yesterday's unfinished session is not resumed today", async () => {
    await persist(plan("y", { date: "2026-12-06" }));
    expect(await resumableSession(NOW)).toBeUndefined();
  });

  it("isFinished, active time and minutes", async () => {
    let p = plan();
    expect(isFinished(p)).toBe(false);
    p = addActiveTime(addActiveTime(p, 120_000), 60_000);
    expect(minutesPractised(p)).toBe(3);
    p = finishSession(p, NOW);
    expect(isFinished(p)).toBe(true);
    await persist(p);
    expect((await loadSession("s1"))?.activeMs).toBe(180_000);
    // No active time recorded: the done steps' planned minutes.
    expect(minutesPractised(completeStep(plan(), "warmup_review-1"))).toBe(4);
  });

  it("refuses to persist an invalid plan", async () => {
    await expect(persist({ ...plan(), steps: [] })).rejects.toThrow();
  });
});
