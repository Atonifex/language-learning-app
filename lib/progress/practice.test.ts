/**
 * Spoken-line bookkeeping: attempts are saved (Partner Mode rates them), structures he
 * used correctly move the error log toward "fixed", and only unprompted uses count as
 * "on his own".
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { FeedbackItem } from "@/lib/schemas";
import { _useTestDb, db } from "@/lib/local/db";
import { applyError } from "@/lib/feedback/error-log";
import { localWrite } from "@/lib/local/db";
import { detectStructures } from "@/lib/feedback/structures";
import { structuresUsed as serverStructures } from "@/server/feedback/patterns";
import { creditStructures, lineScores, recordSpokenLine, structureUses } from "./practice";

const shideError = (p: Partial<FeedbackItem> = {}): FeedbackItem => ({
  category: "grammar", severity: 2, original: "我坐高铁来了。", corrected: "我是坐高铁来的。", natural: "我是坐高铁来的。",
  explanation_en: "Use 是…的 for details of a past event.", pattern_id: "shide", confidence: 0.9, acceptable_variants: [], ...p,
});

describe("detectStructures", () => {
  it("matches the server detector on the same sentences", () => {
    const lines = ["既然来了，就多住几天吧。", "我是坐高铁来的。", "不管多忙，他都给我打电话。", "这个出来了", "我以为你走了"];
    for (const l of lines) expect(detectStructures(l)).toEqual(serverStructures(l));
    expect(detectStructures("既然来了，就多住几天吧。")).toEqual(["jiranjiu"]);
  });
});

describe("creditStructures", () => {
  it("credits detected structures, minus flagged errors and judged-wrong lines", () => {
    expect(creditStructures(["jiranjiu", "shide"], { flagged: [shideError()] })).toEqual({ successes: ["jiranjiu"], own: ["jiranjiu"] });
    expect(creditStructures(["jiranjiu"], { accepted: false })).toEqual({ successes: [], own: [] });
  });
  it("counts a prompted structure as a correct use but not as on his own", () => {
    expect(creditStructures(["jiranjiu"], { prompted: ["jiranjiu"] })).toEqual({ successes: ["jiranjiu"], own: [] });
  });
  it("ignores suggestions (they are not errors)", () => {
    expect(creditStructures(["shide"], { flagged: [shideError({ severity: 3 })] }).successes).toEqual(["shide"]);
  });
});

describe("lineScores", () => {
  it("prefers the judge score, else maps the verdict, and flags register issues", () => {
    expect(lineScores("你好", { score: 0.8, structures: 0 })).toEqual({ chars: 2, structures: 0, quality: 0.8 });
    const reg: FeedbackItem = { ...shideError(), category: "register", pattern_id: undefined };
    expect(lineScores("人家想去嘛", { feedback: { verdict: "amber", items: [reg] }, structures: 0 })).toMatchObject({ quality: 0.6, registerIssue: 1, grammarIssue: 0 });
  });
});

describe("recordSpokenLine", () => {
  beforeEach(() => { _useTestDb(`practice-${Math.random()}`); });

  it("saves an attempt, credits the error log and logs own structures", async () => {
    const now = new Date("2026-12-08T09:00:00Z");
    await localWrite("errorLog", applyError(undefined, shideError(), new Date("2026-12-01T09:00:00Z")));
    const audio = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/wav" });
    const r = await recordSpokenLine({ context: "scene", prompt: "How did you get here?", text: "我是坐高铁来的。", feedback: { verdict: "green", items: [] }, spoken: true, audio, ref: "beat:meet-the-family/ch1/b3", now });

    const att = await db().attempts.get(r.attempt.id);
    expect(att).toMatchObject({ context: "scene", prompt: "How did you get here?", responseText: "我是坐高铁来的。", transcript: "我是坐高铁来的。", ref: "beat:meet-the-family/ch1/b3" });
    expect(att?.audioKey).toBe(`attempt:${r.attempt.id}`);
    expect(await db().audio.get(att!.audioKey!)).toBeTruthy();
    expect((await db().errorLog.where("key").equals("pattern:shide").first())?.hitsSinceLastError).toBe(1);
    expect((await structureUses()).map((u) => u.id)).toEqual(["shide"]);
  });

  it("three correct uses move a logged structure to improving", async () => {
    await localWrite("errorLog", applyError(undefined, shideError(), new Date("2026-12-01T09:00:00Z")));
    for (const t of ["我是坐高铁来的。", "她是昨天到的。", "我们是在上海认识的。"]) {
      await recordSpokenLine({ context: "free_talk", prompt: "chat", text: t, feedback: { verdict: "green", items: [] } });
    }
    expect((await db().errorLog.where("key").equals("pattern:shide").first())?.status).toBe("improving");
  });

  it("a red verdict saves the attempt but credits nothing", async () => {
    const r = await recordSpokenLine({ context: "scene", prompt: "p", text: "既然就", feedback: { verdict: "red", items: [] } });
    expect(r.successes).toEqual([]);
    expect(await db().attempts.count()).toBe(1);
    expect(await structureUses()).toEqual([]);
  });
});
