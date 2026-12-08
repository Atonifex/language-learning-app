/** Planner + segment tests: every minute tier, mood and empty-state branch. */
import { describe, expect, it } from "vitest";
import type { BeatType, ErrorLogEntry } from "@/lib/schemas";
import { SessionPlan } from "@/lib/schemas";
import { planSession, toTier, DEFAULT_STORY } from "./planner";
import { selectSegment } from "./segment";
import { StoryPayload, type BeatInfo, type PlannerInput, type StoryPosition } from "./types";

const CODE: Record<string, BeatType> = { N: "narration", D: "dialogue", C: "choice", G: "challenge", S: "speak", L: "live_scene", P: "primer_tale", X: "generated", "!": "cliffhanger" };
/** "NDCG?" → beats; a "?" after a letter marks a beat whose condition currently fails. */
function beats(code: string): BeatInfo[] {
  const out: BeatInfo[] = [];
  for (const ch of code) {
    if (ch === "?") { out[out.length - 1]!.active = false; continue; }
    out.push({ id: `b${out.length}`, type: CODE[ch]!, active: true });
  }
  return out;
}

const CH1 = "NDCDSDGCDS!"; // meet-the-family ch-1-1
const CH3 = "DCDCD?D?LSDS!"; // ch-1-3: a live scene mid-chapter

function story(over: Partial<StoryPosition> = {}): StoryPosition {
  return {
    slug: "meet-the-family", title: { zh: "见家长", en: "Meet the Family" }, started: true, complete: false,
    chapterId: "ch-1-1", chapterNumber: 1, chapterTitle: { zh: "落地", en: "Landing" }, beatIndex: 0, beats: beats(CH1),
    replay: [
      { chapterId: "ch-0", beatId: "g1", type: "challenge", game: "menu_rush" },
      { chapterId: "ch-0", beatId: "g2", type: "challenge", game: "upgrade_it" },
      { chapterId: "ch-0", beatId: "s1", type: "speak" },
    ],
    ...over,
  };
}

const err = (key: string, status: ErrorLogEntry["status"] = "active"): ErrorLogEntry => ({ id: key, errorType: "grammar", key, example: "x", count: 3, hitsSinceLastError: 0, lastSeen: "2026-12-01T00:00:00Z", status, source: "engine" });

function input(over: Partial<PlannerInput> = {}): PlannerInput {
  return {
    id: "s1", date: "2026-12-07", now: "2026-12-07T08:00:00.000Z", minutes: 15, mood: "ok",
    cards: { due: 20, fresh: 5 }, weakPoints: [err("sound:half_third")], learnerWeakPoints: ["half_third"], story: story(), ...over,
  };
}

const kinds = (p: SessionPlan) => p.steps.map((s) => s.kind);
const mins = (p: SessionPlan) => p.steps.map((s) => s.minutes);
const storyOf = (p: SessionPlan) => StoryPayload.parse(p.steps.find((s) => s.kind === "story_beat")!.payload);

describe("selectSegment", () => {
  it("reaches 2 challenges + 1 speak, then finishes a short chapter to its cliffhanger", () => {
    const s = selectSegment(beats(CH1), 0, { budget: 7, minChallenges: 2, minSpeaks: 1, allowLive: true });
    expect(s.satisfied).toBe(true);
    expect(s.to).toBe(11);
    expect(s.endsChapter).toBe(true);
    expect(s.challenges).toBeGreaterThanOrEqual(2);
  });

  it("stops at a natural pause when the chapter is too long for the budget", () => {
    const long = beats("DCDGDSDGDCDGDSDGDS!");
    const s = selectSegment(long, 0, { budget: 4, minChallenges: 2, minSpeaks: 1, allowLive: true });
    expect(s.satisfied).toBe(true);
    expect(s.to).toBeLessThan(long.length);
    expect(s.minutes).toBeLessThanOrEqual(4 * 1.3);
    // never ends right before passive beats: the next beat is interactive
    expect(["narration", "dialogue", "generated", "cliffhanger"]).not.toContain(long[s.to]!.type);
  });

  it("stops before a live scene when live is not allowed (low mood)", () => {
    const s = selectSegment(beats(CH3), 0, { budget: 7, minChallenges: 1, minSpeaks: 1, allowLive: false });
    expect(s.live).toBe(0);
    expect(beats(CH3)[s.to]!.type).toBe("live_scene");
  });

  it("great mood reaches through to a nearby live scene", () => {
    const b = beats("DGDSDGDDL!");
    const plain = selectSegment(b, 0, { budget: 7, minChallenges: 2, minSpeaks: 1, allowLive: true });
    const great = selectSegment(b, 0, { budget: 7, minChallenges: 2, minSpeaks: 1, allowLive: true, includeLive: true });
    expect(plain.live).toBe(0);
    expect(great.live).toBe(1);
  });

  it("skips inactive beats at the start and in the counts", () => {
    const s = selectSegment(beats("G?S?DGCS!"), 0, { budget: 7, minChallenges: 2, minSpeaks: 1, allowLive: true });
    expect(s.from).toBe(2);
    expect(s.satisfied).toBe(true);
  });

  it("reports an unsatisfied tail and an empty segment at the chapter end", () => {
    const tail = selectSegment(beats(CH1), 7, { budget: 7, minChallenges: 2, minSpeaks: 1, allowLive: true });
    expect(tail.satisfied).toBe(false);
    expect(tail.endsChapter).toBe(true);
    const none = selectSegment(beats(CH1), 11, { budget: 7, minChallenges: 2, minSpeaks: 1, allowLive: true });
    expect(none.to).toBe(none.from);
  });
});

describe("planSession", () => {
  it("default 15 minutes: review 4, story 7, report 2, accent 2", () => {
    const p = planSession(input());
    expect(SessionPlan.parse(p)).toBeTruthy();
    expect(kinds(p)).toEqual(["warmup_review", "story_beat", "upgrade_report", "accent_drill"]);
    expect(mins(p)).toEqual([4, 7, 2, 2]);
    expect(p.minutes).toBe(15);
    const sp = storyOf(p);
    expect(sp.minChallenges).toBe(2);
    expect(sp.to).toBeGreaterThan(sp.from);
    expect(p.steps[2]!.payload.storyStepId).toBe(p.steps[1]!.id);
    expect(p.steps[3]!.payload.drillId).toBeTruthy();
  });

  it("is deterministic", () => {
    expect(planSession(input())).toEqual(planSession(input()));
  });

  it("tiers: 5 → review + micro-drill; 10 → four steps with relaxed story; 20 → longer", () => {
    const five = planSession(input({ minutes: 5 }));
    expect(kinds(five)).toEqual(["warmup_review", "accent_drill"]);
    expect(mins(five)).toEqual([3, 2]);
    const ten = planSession(input({ minutes: 10 }));
    expect(kinds(ten)).toEqual(["warmup_review", "story_beat", "upgrade_report", "accent_drill"]);
    expect(mins(ten)).toEqual([3, 4, 1.5, 1.5]);
    expect(storyOf(ten).minChallenges).toBe(1);
    const twenty = planSession(input({ minutes: 20 }));
    expect(mins(twenty)).toEqual([6, 9, 3, 2]);
    expect(toTier(7)).toBe(5);
    expect(toTier(45)).toBe(20);
  });

  it("5 minutes with a grammar weak point and a replayable speak beat → one speak turn", () => {
    const p = planSession(input({ minutes: 5, weakPoints: [err("sig:de_de")], learnerWeakPoints: ["complex_sentences"] }));
    expect(kinds(p)).toEqual(["warmup_review", "story_beat"]);
    const sp = storyOf(p);
    expect(sp.to).toBe(sp.from); // no new beats, just the replayed line
    expect(sp.extras).toEqual([{ chapterId: "ch-0", beatId: "s1", type: "speak" }]);
  });

  it("5 minutes with no speak beat to replay falls back to the micro-drill", () => {
    const p = planSession(input({ minutes: 5, weakPoints: [err("sig:de_de")], learnerWeakPoints: [], story: story({ replay: [] }) }));
    expect(kinds(p)).toEqual(["warmup_review", "accent_drill"]);
  });

  it("low mood: one tier shorter, more review, gentle dial, no live scene", () => {
    const p = planSession(input({ mood: "low", story: story({ chapterId: "ch-1-3", beats: beats(CH3) }) }));
    expect(p.mood).toBe("low");
    expect(mins(p)).toEqual([4, 3, 1.5, 1.5]); // 10-minute shape with a minute moved to review
    const sp = storyOf(p);
    expect(sp.allowLive).toBe(false);
    expect(sp.dial).toBe("B1");
    expect(sp.to).toBeLessThanOrEqual(8); // stops before the live scene at index 8
    expect(p.steps.find((s) => s.kind === "accent_drill")!.payload.items).toHaveLength(3);
  });

  it("low mood at 5 minutes stays 5 minutes", () => {
    expect(planSession(input({ mood: "low", minutes: 5 })).minutes).toBe(5);
  });

  it("great mood: includes the next live scene and a stretch challenge", () => {
    const p = planSession(input({ mood: "great", story: story({ chapterId: "ch-1-3", beats: beats(CH3) }) }));
    const sp = storyOf(p);
    expect(sp.includeLive).toBe(true);
    expect(sp.to).toBeGreaterThan(8); // through the live scene
    expect(sp.stretch).toEqual({ chapterId: "ch-0", beatId: "g2", type: "challenge", game: "upgrade_it" });
  });

  it("no cards due: the review minutes go to the story", () => {
    const p = planSession(input({ cards: { due: 0, fresh: 0 } }));
    expect(kinds(p)).toEqual(["story_beat", "upgrade_report", "accent_drill"]);
    expect(mins(p)).toEqual([11, 2, 2]);
    expect(StoryPayload.parse(p.steps[0]!.payload).budget).toBe(11);
    expect(p.steps[1]!.payload.includeCards).toBe(false);
  });

  it("no cards at 5 minutes: a short story segment + drill", () => {
    const p = planSession(input({ minutes: 5, cards: { due: 0, fresh: 0 } }));
    expect(kinds(p)).toEqual(["story_beat", "accent_drill"]);
    expect(mins(p)).toEqual([3, 2]);
  });

  it("no story started: chapter 1 from the top", () => {
    const p = planSession(input({ story: story({ started: false }) }));
    const sp = storyOf(p);
    expect(sp.slug).toBe("meet-the-family");
    expect(sp.chapterId).toBe("ch-1-1");
    expect(sp.from).toBe(0);
    expect(sp.note).toMatch(/first chapter/);
  });

  it("no story content: the runner resolves chapter 1 at play time", () => {
    const p = planSession(input({ story: null }));
    const sp = storyOf(p);
    expect(sp.slug).toBe(DEFAULT_STORY);
    expect(sp.chapterId).toBeNull();
    expect(sp.to).toBeNull();
  });

  it("a thin chapter tail gets a replayed challenge (fallback)", () => {
    const p = planSession(input({ story: story({ beatIndex: 7 }) }));
    const sp = storyOf(p);
    expect(sp.from).toBe(7);
    expect(sp.extras.length).toBeGreaterThan(0);
    expect(sp.extras.every((e) => e.type === "challenge")).toBe(true);
  });

  it("finished story: replay a challenge and a speak beat", () => {
    const p = planSession(input({ story: story({ complete: true }) }));
    const sp = storyOf(p);
    expect(p.steps[1]!.title).toMatch(/Replay/);
    expect(sp.extras.map((e) => e.type).sort()).toEqual(["challenge", "challenge", "speak"]);
  });

  it("finished story with nothing to replay: story time goes to review", () => {
    const p = planSession(input({ story: story({ complete: true, replay: [] }) }));
    expect(kinds(p)).toEqual(["warmup_review", "upgrade_report", "accent_drill"]);
    expect(mins(p)).toEqual([11, 2, 2]);
  });

  it("nothing at all (no cards, nothing to play): the drill takes the session", () => {
    const p = planSession(input({ cards: { due: 0, fresh: 0 }, story: story({ complete: true, replay: [] }) }));
    expect(kinds(p)).toEqual(["accent_drill"]);
    expect(p.steps[0]!.minutes).toBe(15);
    expect(p.steps[0]!.payload.items).toHaveLength(8);
  });

  it("carries advanceChapter through when the run sits at a finished chapter", () => {
    const p = planSession(input({ story: story({ advanceChapter: true, chapterId: "ch-1-2" }) }));
    expect(storyOf(p).advanceChapter).toBe(true);
    expect(storyOf(p).chapterId).toBe("ch-1-2");
  });
});
