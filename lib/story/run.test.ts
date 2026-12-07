// Run-state reducer: effects, conditions, skipping, chapter flow and resume.
import { describe, expect, it } from "vitest";
import type { Beat, Character } from "@/lib/schemas";
import { applyEffects, evalCondition, getTurns, newRun, nextChapterId, nextPlayableIndex, playedIndices, reduceRun, storyProgress } from "./run";
import type { PlayableChapter } from "./types";

const char = (id: string, start?: number): Character => ({
  id, name: id, age: 40, role: "r", bio: "", personality: "", speechStyle: "", register: "neutral",
  voice: { gender: "male" }, accentFeatures: [], isRomanceable: false, meter: start === undefined ? undefined : { kind: "respect", start },
});
const n = (id: string, requires?: Beat["requires"]): Beat => ({ id, type: "narration", text: [{ zh: "你好", en: "hi" }], requires });
const chapter = (id: string, beats: Beat[]): PlayableChapter => ({ id, number: 1, title: { zh: id, en: id }, summary: "", hook: "", cliffhanger: "", estMinutes: 5, targets: { patterns: [], vocab: [], canDo: [], culture: [] }, beats, act: 1, actTitle: "" });

const story = {
  slug: "s",
  cast: [char("dad", 30), char("mom", 60), char("ajie")],
  chapters: [chapter("c1", [n("a"), n("b", { flags: { drank: true } }), n("c")]), chapter("c2", []), chapter("c3", [n("x")])],
};

describe("run state", () => {
  it("seeds meters from the cast's authored starts", () => {
    const r = newRun(story, "2026-01-01T00:00:00.000Z");
    expect(r.meters).toEqual({ dad: 30, mom: 60 });
    expect(r.chapterId).toBe("c1");
    expect(r.id).toBe("run:s");
  });

  it("applies meter deltas with clamping and sets flags", () => {
    const r = applyEffects(newRun(story), { meters: { dad: 80, ajie: -10, newbie: 5 }, flags: { drank: true, toast_style: "funny" } });
    expect(r.meters.dad).toBe(100);
    expect(r.meters.ajie).toBe(40); // unknown meters start at 50
    expect(r.meters.newbie).toBe(55);
    expect(r.flags).toEqual({ drank: true, toast_style: "funny" });
  });

  it("evaluates flags, meterMin and meterMax; false matches unset", () => {
    const r = applyEffects(newRun(story), { flags: { greeting: "proper" } });
    expect(evalCondition({ flags: { greeting: "proper" } }, r)).toBe(true);
    expect(evalCondition({ flags: { greeting: "bama" } }, r)).toBe(false);
    expect(evalCondition({ flags: { drank: false } }, r)).toBe(true);
    expect(evalCondition({ meterMin: { dad: 30 } }, r)).toBe(true);
    expect(evalCondition({ meterMin: { dad: 31 } }, r)).toBe(false);
    expect(evalCondition({ meterMax: { mom: 59 } }, r)).toBe(false);
    expect(evalCondition(undefined, r)).toBe(true);
  });

  it("skips beats whose conditions fail", () => {
    const beats = story.chapters[0]!.beats;
    const r = newRun(story);
    expect(nextPlayableIndex(beats, r, 1)).toBe(2);
    const advanced = reduceRun(r, { type: "advance", beats });
    expect(advanced.beatIndex).toBe(2);
    const drank = reduceRun(reduceRun(r, { type: "choose", beatId: "q", optionId: "yes", effects: { flags: { drank: true } } }), { type: "advance", beats });
    expect(drank.beatIndex).toBe(1);
    expect(drank.choices).toEqual({ q: "yes" });
    expect(playedIndices(beats, r, 3)).toEqual([0, 2]);
  });

  it("moves to the next playable chapter, skipping empty skeleton chapters, then completes", () => {
    expect(nextChapterId(story, "c1")).toBe("c3");
    let r = reduceRun(newRun(story), { type: "complete_chapter", story });
    expect(r.chapterId).toBe("c3");
    expect(r.completedChapters).toEqual(["c1"]);
    r = reduceRun(r, { type: "complete_chapter", story });
    expect(r.outcome).toBe("complete");
    expect(storyProgress(r, story)).toBe(1);
  });

  it("records turns per chapter and survives a JSON round trip (resume)", () => {
    let r = newRun(story);
    r = reduceRun(r, { type: "turn", turn: { text: "既然来了，就吃吧", beatId: "a", at: "t" } });
    r = reduceRun(r, { type: "advance", beats: story.chapters[0]!.beats });
    r = reduceRun(r, { type: "cache_generated", beatId: "g1", content: { lines: [] } });
    const resumed = JSON.parse(JSON.stringify(r)) as typeof r;
    expect(resumed.beatIndex).toBe(2);
    expect(getTurns(resumed)).toHaveLength(1);
    expect(resumed.generated.g1).toEqual({ lines: [] });
    expect(getTurns(resumed, "c3")).toEqual([]);
  });
});
