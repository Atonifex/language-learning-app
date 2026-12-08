// Weekly Report request building and graceful failure when the route is missing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { _useTestDb, newId } from "@/lib/local/db";
import { fetchWeeklyReport, weeklyRequest } from "./weekly";

const agg = { weekOf: "2026-12-07", errorsFixed: [], errorsImproving: [], errorsActive: [], structuresUsed: ["jiranjiu"] };

describe("weekly report", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("merges aggregates with page numbers", () => {
    const req = weeklyRequest(agg, { minutes: [{ date: "a", minutes: 10 }, { date: "b", minutes: 5 }], sessions: 2, accent: [{ week: "2026-11-30", score: 70, n: 3 }], structures: ["jiranjiu", "suiran"], partnerName: "小雨" });
    expect(req).toMatchObject({ minutesPracticed: 15, sessions: 2, structuresUsed: ["jiranjiu", "suiran"], accent: [{ week: "2026-11-30", score: 70 }], partnerName: "小雨" });
  });
  it("reports 'not ready' on a 404 instead of throwing", async () => {
    _useTestDb(`wk-${newId()}`);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 })));
    const r = await fetchWeeklyReport({ minutes: [], sessions: 0, accent: [], structures: [] });
    expect(r).toMatchObject({ ok: false, reason: "not_ready" });
  });
});
