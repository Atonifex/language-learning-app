/** Story position, play-time segment resolution, story card, Life Hook shape and report lines. */
import { describe, expect, it } from "vitest";
import type { StoryRun } from "@/lib/local/db";
import type { Beat } from "@/lib/schemas";
import type { PlayableStory } from "@/lib/story/types";
import { currentRun, positionFrom } from "./inputs";
import { lifeHookStoryOf } from "./lifehook";
import { reportTurns } from "./report";
import { partnerLinesFrom, prepareRun, resolveSegment } from "./story-step";
import { storyCardFrom } from "./today";
import { StoryPayload } from "./types";

const line = { zh: "你好", en: "hi" };
const b = (id: string, type: Beat["type"], extra: Record<string, unknown> = {}): Beat => {
  switch (type) {
    case "dialogue": return { id, type, lines: [{ ...line, speaker: "mom" }], ...extra } as Beat;
    case "choice": return { id, type, prompt: line, options: [{ id: "a", zh: "好", en: "ok" }, { id: "b", zh: "不", en: "no" }], ...extra } as Beat;
    case "speak": return { id, type, prompt: { zh: "跟{partnerName}说", en: "Tell {partnerName}" }, modelAnswers: ["{partnerName}，我们走吧"], ...extra } as Beat;
    case "challenge": return { id, type, game: "menu_rush", framing: line, config: {}, targets: [], ...extra } as Beat;
    case "cliffhanger": return { id, type, text: [line], ...extra } as Beat;
    default: return { id, type: "narration", text: [line], ...extra } as Beat;
  }
};
const chapter = (id: string, number: number, beats: Beat[]) => ({
  id, number, act: 1, actTitle: "One", title: { zh: `第${number}`, en: `Ch ${number}` }, summary: "", hook: `hook ${number}`, cliffhanger: `cliff ${number}`, estMinutes: 6,
  targets: { patterns: [], vocab: [], canDo: [], culture: [] }, beats,
});
const STORY: PlayableStory = {
  slug: "meet-the-family", lang: "zh", source: "bible", title: { zh: "见家长", en: "Meet the Family" }, tagline: "tagline", level: "B1", status: "complete", themes: [],
  setting: { place: "", time: "", description: "" }, cast: [], primerTales: [], patterns: [], rewards: {},
  chapters: [
    chapter("c1", 1, [b("n", "narration"), b("d1", "dialogue"), b("ch1", "choice"), b("s1", "speak"), b("g1", "challenge"), b("d2", "dialogue", { requires: { flags: { x: true } } }), b("!", "cliffhanger")]),
    chapter("c2", 2, [b("d", "dialogue"), b("g2", "challenge"), b("s2", "speak"), b("!2", "cliffhanger")]),
    chapter("c3", 3, []), // skeleton
  ],
};
const run = (over: Partial<StoryRun> = {}): StoryRun => ({
  id: "run:meet-the-family", storySlug: "meet-the-family", chapterId: "c1", beatIndex: 0, choices: {}, flags: {}, meters: {}, generated: {}, completedChapters: [],
  startedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", ...over,
});
const payload = (over: Partial<StoryPayload> = {}) => StoryPayload.parse({ slug: "meet-the-family", chapterId: "c1", from: 0, to: 5, ...over });

describe("positionFrom", () => {
  it("no run: chapter 1 from the top, not started, nothing to replay", () => {
    const p = positionFrom(STORY);
    expect(p).toMatchObject({ started: false, complete: false, chapterId: "c1", beatIndex: 0, replay: [] });
    expect(p.beats.find((x) => x.id === "d2")!.active).toBe(false); // condition fails
  });

  it("mid-chapter: replay holds the challenge/speak beats already passed", () => {
    const p = positionFrom(STORY, run({ beatIndex: 5 }));
    expect(p.started).toBe(true);
    expect(p.beatIndex).toBe(6); // d2's condition fails, so the next playable beat is the cliffhanger
    expect(p.replay.map((r) => r.beatId)).toEqual(["s1", "g1"]);
  });

  it("chapter finished but not advanced: moves to the next chapter and flags it", () => {
    const p = positionFrom(STORY, run({ beatIndex: 7 }));
    expect(p).toMatchObject({ chapterId: "c2", beatIndex: 0, advanceChapter: true });
  });

  it("finished story: complete, everything replayable", () => {
    const p = positionFrom(STORY, run({ chapterId: "c2", outcome: "complete", completedChapters: ["c1", "c2"] }));
    expect(p.complete).toBe(true);
    expect(p.replay.map((r) => r.beatId)).toEqual(["s1", "g1", "g2", "s2"]);
  });

  it("currentRun prefers the latest unfinished main-story run", () => {
    const runs = [run({ storySlug: "a", updatedAt: "1" }), run({ storySlug: "lifehook-x", updatedAt: "9" }), run({ storySlug: "b", updatedAt: "5", outcome: "complete" })];
    expect(currentRun(runs)?.storySlug).toBe("a");
    expect(currentRun([runs[2]!])?.storySlug).toBe("b");
    expect(currentRun([])).toBeUndefined();
  });
});

describe("play-time segment", () => {
  it("uses the plan's segment when the run is where the plan expected", () => {
    expect(resolveSegment(STORY, run(), payload())).toEqual({ chapterId: "c1", from: 0, to: 5 });
  });

  it("recomputes from the live position when the run moved since planning", () => {
    const seg = resolveSegment(STORY, run({ beatIndex: 3 }), payload({ budget: 7, minChallenges: 1, minSpeaks: 1 }));
    expect(seg.from).toBe(3);
    expect(seg.to).toBe(7);
  });

  it("resolves an unplanned segment (no content at planning time)", () => {
    const seg = resolveSegment(STORY, run(), payload({ chapterId: null, to: null, budget: 7, minChallenges: 2, minSpeaks: 1 }));
    expect(seg.from).toBe(0);
    expect(seg.to).toBeGreaterThan(3);
  });

  it("replay-only payloads play no new beats; a finished story has none", () => {
    expect(resolveSegment(STORY, run({ beatIndex: 2 }), payload({ from: 2, to: 2 }))).toEqual({ chapterId: "c1", from: 2, to: 2 });
    expect(resolveSegment(STORY, run({ outcome: "complete" }), payload()).to).toBe(0);
  });

  it("prepareRun advances a finished chapter once, and fixes a skeleton chapter", () => {
    const r = prepareRun(STORY, run({ beatIndex: 7 }), { advanceChapter: true, chapterId: "c2" });
    expect(r).toMatchObject({ chapterId: "c2", beatIndex: 0, completedChapters: ["c1"] });
    expect(prepareRun(STORY, r, { advanceChapter: true, chapterId: "c2" })).toBe(r);
    expect(prepareRun(STORY, run({ chapterId: "c3" }), { advanceChapter: false, chapterId: null }).chapterId).toBe("c1");
  });

  it("partner lines fill the partner's name", () => {
    expect(partnerLinesFrom(STORY.chapters[0]!.beats, { partnerName: "小月" })[0]).toMatchObject({ zh: "小月，我们走吧", source: "speak" });
  });
});

describe("storyCardFrom", () => {
  it("shows the last finished chapter's cliffhanger and the next chapter", () => {
    const c = storyCardFrom(STORY, run({ chapterId: "c2", completedChapters: ["c1"] }));
    expect(c).toMatchObject({ started: true, chapterNumber: 2, cliffhanger: "cliff 1", chaptersDone: 1, chapterCount: 3 });
    expect(c.next).toBeUndefined(); // c3 is a skeleton
    expect(storyCardFrom(STORY)).toMatchObject({ started: false, chapterNumber: 1, cliffhanger: undefined, next: { number: 2 } });
  });
});

describe("lifeHookStoryOf", () => {
  const story = { ...STORY, slug: "lifehook-h1", source: "lifehook", sig: "abc" };
  it("accepts the signed rehearsal story of this hook only", () => {
    expect(lifeHookStoryOf({ id: "h1", chapter: story })?.slug).toBe("lifehook-h1");
    expect(lifeHookStoryOf({ id: "h2", chapter: story })).toBeNull();
    expect(lifeHookStoryOf({ id: "h1", chapter: { ...story, sig: undefined } })).toBeNull();
    expect(lifeHookStoryOf({ id: "h1", chapter: undefined })).toBeNull();
  });
});

describe("reportTurns", () => {
  it("merges story turns with Chinese wrong-card answers, deduped", () => {
    const t = reportTurns([{ text: "我很喜欢", situation: "s" }, { text: "我很喜欢" }], [
      { given: "我喜欢吃面", expected: "我爱吃面条", en: "I love noodles" },
      { given: "to look upon", expected: "看待" }, // English multiple choice: not his Chinese
      { given: "看待", expected: "看待" },
    ]);
    expect(t.map((x) => x.text)).toEqual(["我很喜欢", "我喜欢吃面"]);
    expect(t[1]!.situation).toContain("我爱吃面条");
  });
});

describe("recentDrills", () => {
  it("merges recorded and planned drills, newest first", async () => {
    const { _useTestDb, db } = await import("@/lib/local/db");
    const { recentDrills } = await import("./inputs");
    _useTestDb(`inputs-drills-${Math.random()}`);
    const plan = (id: string, at: string, drillId: string) => ({ id, date: at.slice(0, 10), startedAt: at, minutes: 15, mood: "ok", currentStep: 0, steps: [{ id: "accent_drill-1", kind: "accent_drill", minutes: 2, title: "t", payload: { drillId }, done: false }], stepState: {} });
    await db().sessions.bulkPut([plan("s1", "2026-12-05T08:00:00.000Z", "ad-half-third"), plan("s2", "2026-12-06T08:00:00.000Z", "ad-neutral-tone")] as never);
    await db().attempts.put({ id: "a", context: "drill", prompt: "x", responseText: "", ref: "accent:ad-n-ng:1", createdAt: "2026-12-07T08:00:00.000Z" });
    expect(await recentDrills()).toEqual(["ad-n-ng", "ad-neutral-tone", "ad-half-third"]);
  });
});
