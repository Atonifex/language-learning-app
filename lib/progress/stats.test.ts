// Progress computations: radar geometry, word counts, structures, accent trend,
// minutes per day, streak and story progress.
import { describe, expect, it } from "vitest";
import { DEFAULT_LEARNER_MODEL, type SessionPlan } from "@/lib/schemas";
import { accentTrend, currentStreak, describeTrend, minutesPerDay, radarPoints, radarRing, sessionMinutes, storyProgressRows, structuresUsed, weekStart, wordCounts } from "./stats";

const session = (date: string, startedAt: string, endedAt?: string, done = [true]): SessionPlan => ({
  id: date + startedAt, date, minutes: 15, mood: "ok", currentStep: 0, stepState: {}, startedAt, endedAt,
  steps: done.map((d, i) => ({ id: `s${i}`, kind: "warmup_review", minutes: 3, title: "x", payload: {}, done: d })),
});

describe("radar", () => {
  it("puts the first axis straight up and scales by value", () => {
    const pts = radarPoints({ ...DEFAULT_LEARNER_MODEL.skillScores, listening: 100 }, 100, 100, 80);
    expect(pts).toHaveLength(7);
    expect(pts[0]).toMatchObject({ skill: "listening", x: 100, y: 20 });
    expect(radarRing(1, 100, 100, 80).split(" ")[0]).toBe("100,20");
  });
  it("clamps out-of-range values", () => {
    const pts = radarPoints({ ...DEFAULT_LEARNER_MODEL.skillScores, listening: 250 }, 0, 0, 10);
    expect(pts[0]!.value).toBe(100);
  });
});

describe("words and structures", () => {
  it("counts known and learning words by HSK", () => {
    const c = wordCounts([{ status: "known", hsk: 4 }, { status: "known", hsk: 7 }, { status: "known" }, { status: "learning", hsk: 5 }, { status: "triage" }]);
    expect(c).toEqual({ known: 3, learning: 1, byHsk: { "4": 1, "7-9": 1, other: 1 } });
  });
  it("merges learner-model structures with error-log successes", () => {
    const out = structuresUsed({ structuresUsed: ["jiranjiu"] }, [
      { key: "suiran_danshi", status: "improving", hitsSinceLastError: 2, errorType: "grammar" },
      { key: "ba_construction", status: "active", hitsSinceLastError: 1, errorType: "grammar" },
      { key: "half_third", status: "fixed", hitsSinceLastError: 3, errorType: "tone" },
    ]);
    expect(out).toEqual(["jiranjiu", "suiran_danshi"]);
  });
  it("reads namespaced pattern keys from the error log", () => {
    const out = structuresUsed({ structuresUsed: [] }, [{ key: "pattern:shide", status: "improving", hitsSinceLastError: 3, errorType: "grammar" }], new Set(["shide"]));
    expect(out).toEqual(["shide"]);
  });
});

describe("accent trend", () => {
  it("averages scored attempts per ISO week and ignores unscored ones", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const pts = accentTrend([
      { createdAt: "2026-12-01T10:00:00Z", scores: { overall: 60 } },
      { createdAt: "2026-12-02T10:00:00Z", scores: { accuracy: 70 } },
      { createdAt: "2026-12-08T10:00:00Z", scores: { overall: 80 } },
      { createdAt: "2026-12-09T10:00:00Z" },
    ], 8, now);
    expect(pts).toEqual([{ week: "2026-11-30", score: 65, n: 2 }, { week: "2026-12-07", score: 80, n: 1 }]);
    expect(describeTrend(pts)).toMatch(/Up 15/);
    expect(weekStart(new Date("2026-12-13T23:00:00Z"))).toBe("2026-12-07");
  });
});

describe("minutes", () => {
  it("uses wall-clock minutes when ended, capped at 60, else completed steps", () => {
    expect(sessionMinutes(session("d", "2026-12-07T10:00:00Z", "2026-12-07T10:14:00Z"))).toBe(14);
    expect(sessionMinutes(session("d", "2026-12-07T10:00:00Z", "2026-12-08T10:00:00Z"))).toBe(60);
    expect(sessionMinutes(session("d", "2026-12-07T10:00:00Z", undefined, [true, true, false]))).toBe(6);
  });
  it("zero-fills days and computes the streak", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const days = minutesPerDay([session("2026-12-06", "2026-12-06T10:00:00Z", "2026-12-06T10:15:00Z"), session("2026-12-05", "2026-12-05T10:00:00Z", "2026-12-05T10:10:00Z")], 4, now);
    expect(days).toEqual([{ date: "2026-12-04", minutes: 0 }, { date: "2026-12-05", minutes: 10 }, { date: "2026-12-06", minutes: 15 }, { date: "2026-12-07", minutes: 0 }]);
    expect(currentStreak(days)).toBe(2);
  });
});

describe("story progress", () => {
  it("computes completed fraction per run", () => {
    const rows = storyProgressRows(
      [{ storySlug: "meet-the-family", completedChapters: ["a", "b"], chapterId: "c" }, { storySlug: "shanghai-deal", completedChapters: [], chapterId: "a", outcome: "complete" }],
      [{ slug: "meet-the-family", title: "见家长", chapterCount: 16 }, { slug: "shanghai-deal", title: "上海合伙人", chapterCount: 15 }],
    );
    expect(rows[0]).toMatchObject({ slug: "shanghai-deal", done: 15, fraction: 1 });
    expect(rows[1]).toMatchObject({ slug: "meet-the-family", done: 2, total: 16 });
  });
});
