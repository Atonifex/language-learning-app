/**
 * Error-log tests: the active → improving → fixed state machine (pure), and the
 * Dexie-backed record/upsert/top-weak-points flow on fake-indexeddb.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { ErrorLogEntry, FeedbackItem } from "@/lib/schemas";
import { _useTestDb, db } from "@/lib/local/db";
import { applyError, applySuccess, nextStatus, recordFeedback, recordPatternSuccesses, recordSuccess, statusEvents, topWeakPoints, weeklyAggregates } from "./error-log";
import { errorSignature, minimalDiff } from "./signature";

const DAY = 86_400_000;
const t0 = new Date("2026-12-01T09:00:00Z");
const at = (days: number) => new Date(t0.getTime() + days * DAY);

const item = (p: Partial<FeedbackItem> = {}): FeedbackItem => ({
  category: "grammar", severity: 2, original: "他跑的很快。", corrected: "他跑得很快。", natural: "他跑得很快。",
  explanation_en: "Use 得 after a verb.", confidence: 0.9, acceptable_variants: [], ...p,
});

describe("signature", () => {
  it("merges the same habit across different sentences via the minimal diff", () => {
    expect(minimalDiff("他跑的很快", "他跑得很快")).toEqual({ removed: "的", added: "得" });
    expect(errorSignature(item())).toBe(errorSignature(item({ original: "她说的非常好", corrected: "她说得非常好" })));
  });

  it("prefers pattern ids and sound ids", () => {
    expect(errorSignature(item({ pattern_id: "shide" }))).toBe("pattern:shide");
    expect(errorSignature(item({ sound: "mai3_mai4" }))).toBe("sound:mai3_mai4");
  });
});

describe("status machine (pure)", () => {
  const base = (): ErrorLogEntry => applyError(undefined, item(), t0);

  it("starts active with count 1", () => {
    const e = base();
    expect(e.status).toBe("active");
    expect(e.count).toBe(1);
    expect(e.hitsSinceLastError).toBe(0);
  });

  it("becomes improving after 3 correct uses", () => {
    let e = base();
    e = applySuccess(e, at(1));
    e = applySuccess(e, at(1));
    expect(e.status).toBe("active");
    e = applySuccess(e, at(1));
    expect(e.status).toBe("improving");
  });

  it("needs both ≥ 6 hits and ≥ 7 days to be fixed", () => {
    let e = base();
    for (let i = 0; i < 6; i++) e = applySuccess(e, at(2));
    expect(e.hitsSinceLastError).toBe(6);
    expect(e.status).toBe("improving"); // enough hits, too soon
    e = applySuccess(e, at(7));
    expect(e.status).toBe("fixed");
    expect(nextStatus({ status: "improving", hitsSinceLastError: 5, lastSeen: t0.toISOString() }, at(30))).toBe("improving");
  });

  it("goes back to active (and resets hits) when the error recurs", () => {
    let e = base();
    for (let i = 0; i < 7; i++) e = applySuccess(e, at(8));
    expect(e.status).toBe("fixed");
    e = applyError(e, item({ original: "我写的很慢。", corrected: "我写得很慢。" }), at(9));
    expect(e.status).toBe("active");
    expect(e.count).toBe(2);
    expect(e.hitsSinceLastError).toBe(0);
    expect(e.example).toBe("我写的很慢。");
  });
});

describe("recordFeedback / recordSuccess (Dexie)", () => {
  beforeEach(() => { _useTestDb(`errlog-${Math.random()}`); });

  it("stores the feedback result and upserts loggable items by key", async () => {
    const data = { verdict: "amber", items: [item()] };
    const changed = await recordFeedback([item()], { level: "turn", data, now: t0 });
    expect(changed).toHaveLength(1);
    expect(await db().feedback.count()).toBe(1);
    await recordFeedback([item({ original: "她说的非常好", corrected: "她说得非常好" })], { level: "turn", now: at(1) });
    const rows = await db().errorLog.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.count).toBe(2);
    // queued for Supabase sync
    expect(await db().syncQueue.where("table").equals("errorLog").count()).toBe(2);
  });

  it("skips upgrades and low-confidence suggestions, keeps register notes", async () => {
    await recordFeedback([
      item({ severity: 3, category: "complexity", original: "因为A所以B", corrected: "之所以B是因为A" }),
      item({ severity: 3, category: "naturalness", explanation_en: "Suggestion: maybe 吧", original: "走", corrected: "走吧走" }),
      item({ severity: 3, category: "register", original: "人家不要", corrected: "我不要", explanation_en: "Register note: 人家" }),
    ], { level: "turn", now: t0 });
    const rows = await db().errorLog.toArray();
    expect(rows.map((r) => r.errorType)).toEqual(["register"]);
  });

  it("walks a key through improving and fixed, logging status events", async () => {
    const [e] = await recordFeedback([item({ pattern_id: "shide", original: "我坐高铁来了", corrected: "我是坐高铁来的" })], { level: "turn", now: t0 });
    expect(e!.key).toBe("pattern:shide");
    for (let i = 0; i < 3; i++) await recordPatternSuccesses(["shide"], at(1));
    expect((await db().errorLog.get(e!.id))!.status).toBe("improving");
    for (let i = 0; i < 3; i++) await recordSuccess("pattern:shide", at(8));
    expect((await db().errorLog.get(e!.id))!.status).toBe("fixed");
    const events = await statusEvents();
    expect(events.map((x) => x.to)).toEqual(["active", "improving", "fixed"]);
    expect(await recordSuccess("pattern:unknown")).toBeNull();
  });

  it("ranks top weak points: active first, then by count", async () => {
    await recordFeedback([item({ sound: "a" })], { level: "turn", now: t0 });
    await recordFeedback([item({ sound: "b" })], { level: "turn", now: t0 });
    await recordFeedback([item({ sound: "b" })], { level: "turn", now: at(1) });
    await recordFeedback([item({ sound: "c" })], { level: "turn", now: t0 });
    for (let i = 0; i < 3; i++) await recordSuccess("sound:c", at(1));
    const top = await topWeakPoints(3);
    expect(top.map((e) => e.key)).toEqual(["sound:b", "sound:a", "sound:c"]);
    expect(top[2]!.status).toBe("improving");
  });

  it("builds weekly aggregates", async () => {
    await recordFeedback([item({ pattern_id: "shide" })], { level: "turn", now: t0 });
    for (let i = 0; i < 6; i++) await recordSuccess("pattern:shide", at(8));
    await recordFeedback([item({ sound: "n_ng" })], { level: "report", data: { structuresUsed: ["jiranjiu"] }, now: at(8) });
    const agg = await weeklyAggregates(at(9));
    expect(agg.errorsFixed.map((e) => e.key)).toEqual(["pattern:shide"]);
    expect(agg.errorsActive.map((e) => e.key)).toEqual(["sound:n_ng"]);
    expect(agg.structuresUsed).toEqual(["jiranjiu"]);
  });
});
