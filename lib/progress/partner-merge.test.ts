// Partner ratings entering the error log: new entries, re-opened entries, native
// verdicts as successes, and idempotent merging.
import { describe, expect, it } from "vitest";
import type { ErrorLogEntry } from "@/lib/schemas";
import { _useTestDb, db, newId } from "@/lib/local/db";
import { applyRating, mergePartnerRatings, type PulledRating } from "./partner-merge";

const r = (o: Partial<PulledRating>): PulledRating => ({ id: "r1", attemptId: "a1", rating: "bit_off", kind: "attempt", checklist: [], note: null, said: "我想去女朋友家", createdAt: "2026-12-07T10:00:00Z", ...o });
const entry = (key: string, o: Partial<ErrorLogEntry> = {}): ErrorLogEntry => ({ id: `e-${key}`, errorType: "tone", key, example: "x", count: 1, hitsSinceLastError: 1, lastSeen: "2026-12-01T00:00:00Z", status: "improving", source: "engine", ...o });

describe("applyRating", () => {
  it("creates partner-sourced entries for flagged sounds", () => {
    const out = applyRating(new Map(), r({ checklist: ["u_umlaut", "n_ng"], rating: "very_off" }), () => "new");
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ key: "n_ng", source: "partner", count: 2, status: "active", errorType: "pronunciation", example: "我想去女朋友家" });
  });
  it("re-opens an existing entry and resets the success streak", () => {
    const out = applyRating(new Map([["half_third", entry("half_third", { hitsSinceLastError: 2 })]]), r({ checklist: ["half_third"] }));
    expect(out[0]).toMatchObject({ id: "e-half_third", count: 2, hitsSinceLastError: 0, status: "active", source: "partner" });
  });
  it("treats 'sounds native' as a success for tracked sounds", () => {
    const out = applyRating(new Map([["half_third", entry("half_third", { hitsSinceLastError: 2 })], ["some_grammar", entry("some_grammar")]]), r({ rating: "native" }));
    expect(out).toEqual([expect.objectContaining({ key: "half_third", hitsSinceLastError: 3, status: "fixed" })]);
  });
});

describe("mergePartnerRatings", () => {
  it("writes once per rating id and queues for sync", async () => {
    _useTestDb(`pm-${newId()}`);
    const ratings = [r({ id: "x1", checklist: ["rhythm"] }), r({ id: "x2", checklist: ["rhythm"], createdAt: "2026-12-07T11:00:00Z" })];
    expect(await mergePartnerRatings(ratings)).toBe(2);
    expect(await mergePartnerRatings(ratings)).toBe(0);
    const rows = await db().errorLog.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: "rhythm", count: 2 });
  });
});
