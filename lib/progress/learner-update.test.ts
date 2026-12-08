/**
 * Learner-model update: the pure smoothing (each skill moves toward its evidence, a
 * little per observation, capped per update) and the IndexedDB refresh after a session
 * (the Progress radar reads the saved model, so it must actually change).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LEARNER_MODEL, type LearnerModel } from "@/lib/schemas";
import { _useTestDb, db, localWrite, type LocalCard } from "@/lib/local/db";
import { getLearnerModel, saveLearnerModel } from "@/lib/local/profile";
import { MAX_STEP, gatherEvidence, hasEvidence, nextSkill, refreshLearnerModel, skillSignals, updateLearnerModel, type LearnerEvidence } from "./learner-update";
import { recordSpokenLine } from "./practice";

const empty = (): LearnerEvidence => ({ cards: [], lines: [], accent: [], ownStructures: [], newlyMatureWords: 0 });
const model = (): LearnerModel => structuredClone(DEFAULT_LEARNER_MODEL);

describe("skillSignals", () => {
  it("maps card accuracy to skills by card type", () => {
    const s = skillSignals({ ...empty(), cards: [
      { cardType: "listening", correct: true }, { cardType: "fast_speech", correct: false },
      { cardType: "recognition", correct: true }, { cardType: "pattern", correct: true }, { cardType: "tone", correct: false },
    ] });
    expect(s.listening).toEqual([{ kind: "rel", p: 0.5, e: 0.85, n: 2 }]);
    expect(s.reading?.[0]).toMatchObject({ p: 1, n: 1 });
    expect(s.complexity?.[0]).toMatchObject({ p: 1 });
    expect(s.accent?.[0]).toMatchObject({ p: 0 });
    expect(s.speaking).toBeUndefined();
  });

  it("reads speaking, fluency, complexity and register from spoken lines", () => {
    const s = skillSignals({ ...empty(), lines: [
      { context: "scene", quality: 1, chars: 20, structures: 1, registerIssue: 0 },
      { context: "free_talk", quality: 0.6, chars: 7, structures: 0, registerIssue: 1 },
      { context: "card", quality: 0.2, chars: 3, structures: 0 },
    ] });
    expect(s.speaking?.[0]).toMatchObject({ n: 3 });
    expect(s.speaking?.[0]?.kind === "rel" && s.speaking[0].p).toBeCloseTo(0.6);
    // Cards don't count toward length or structure use (the prompt fixes the length).
    expect(s.fluency?.[0]).toMatchObject({ p: 0.75, n: 2 });
    expect(s.complexity?.[0]).toMatchObject({ p: 0.5, n: 2 });
    expect(s.register?.[0]).toMatchObject({ p: 0.5, n: 2 });
  });

  it("treats accent scores as absolute", () => {
    expect(skillSignals({ ...empty(), accent: [80, 90] }).accent).toEqual([{ kind: "abs", mean: 85, n: 2 }]);
  });
});

describe("nextSkill (smoothing)", () => {
  it("moves up above par and down below par, more with more evidence", () => {
    const up3 = nextSkill(60, [{ kind: "rel", p: 1, e: 0.85, n: 3 }]);
    const up20 = nextSkill(60, [{ kind: "rel", p: 1, e: 0.85, n: 20 }]);
    expect(up3).toBeGreaterThan(60);
    expect(up20).toBeGreaterThan(up3);
    expect(nextSkill(60, [{ kind: "rel", p: 0.5, e: 0.85, n: 10 }])).toBeLessThan(60);
    expect(nextSkill(60, [{ kind: "rel", p: 0.85, e: 0.85, n: 10 }])).toBe(60);
  });

  it("caps the step per update and clamps to 0..100", () => {
    expect(nextSkill(50, [{ kind: "rel", p: 1, e: 0, n: 1000 }])).toBe(50 + MAX_STEP);
    expect(nextSkill(99, [{ kind: "abs", mean: 100, n: 1000 }])).toBeLessThanOrEqual(100);
    expect(nextSkill(2, [{ kind: "rel", p: 0, e: 1, n: 1000 }])).toBe(0);
  });

  it("pulls toward an absolute mean only part of the way", () => {
    const v = nextSkill(50, [{ kind: "abs", mean: 90, n: 4 }]);
    expect(v).toBeGreaterThan(50);
    expect(v).toBeLessThan(70);
  });
});

describe("updateLearnerModel", () => {
  it("changes only skills with evidence, adds structures and matured words", () => {
    const prev = model();
    const next = updateLearnerModel(prev, { ...empty(), cards: Array.from({ length: 12 }, () => ({ cardType: "listening" as const, correct: true })), ownStructures: ["jiranjiu"], newlyMatureWords: 3 }, new Date("2026-12-08T10:00:00Z"));
    expect(next.skillScores.listening).toBeGreaterThan(prev.skillScores.listening);
    expect(next.skillScores.reading).toBe(prev.skillScores.reading);
    expect(next.structuresUsed).toEqual(["jiranjiu"]);
    expect(next.knownWordCount).toBe(prev.knownWordCount + 3);
    expect(next.estLevel).toBe(prev.estLevel);
    expect(next.updatedAt).toBe("2026-12-08T10:00:00.000Z");
  });

  it("knows when there is nothing to learn from", () => {
    expect(hasEvidence(empty())).toBe(false);
    expect(hasEvidence({ ...empty(), accent: [70] })).toBe(true);
  });
});

describe("refreshLearnerModel (IndexedDB)", () => {
  beforeEach(async () => {
    _useTestDb(`learner-update-${Math.random()}`);
    await saveLearnerModel(model());
    // The cursor starts at the model's updatedAt; backdate it so test evidence is newer.
    await db().learner.update("me", { updatedAt: "2026-12-01T00:00:00.000Z" });
  });

  const card = (id: string, cardType: LocalCard["cardType"]): LocalCard => ({
    id, noteId: `n-${id}`, cardType, suspended: false, leech: false, due: "2026-12-08T00:00:00.000Z",
    fsrs: { due: "2026-12-08T00:00:00.000Z", stability: 5, difficulty: 5, elapsed_days: 0, scheduled_days: 0, reps: 1, lapses: 0, state: 2, learning_steps: 0 },
  } as unknown as LocalCard);

  it("moves the radar after a session of cards and spoken lines, and counts evidence once", async () => {
    const before = await getLearnerModel();
    const fsrs = card("x", "listening").fsrs;
    for (let i = 0; i < 10; i++) {
      await localWrite("cards", card(`c${i}`, "listening"));
      await localWrite("reviewLogs", { id: `r${i}`, cardId: `c${i}`, rating: 3, responseMs: 900, reviewedAt: `2026-12-08T09:00:0${i}.000Z`, before: fsrs, after: fsrs });
    }
    await recordSpokenLine({ context: "scene", prompt: "Explain why you came", text: "既然来了，我们就一起吃顿饭吧，好不好？", feedback: { verdict: "green", items: [] }, now: new Date("2026-12-08T09:05:00Z") });

    const after = await refreshLearnerModel(new Date("2026-12-08T09:10:00Z"));
    expect(after.skillScores.listening).toBeGreaterThan(before.skillScores.listening);
    expect(after.skillScores.speaking).toBeGreaterThan(before.skillScores.speaking);
    expect(after.skillScores.complexity).toBeGreaterThan(before.skillScores.complexity);
    expect(after.structuresUsed).toContain("jiranjiu");
    expect((await getLearnerModel()).skillScores).toEqual(after.skillScores);

    // Nothing new since: a second refresh leaves the model alone.
    const again = await refreshLearnerModel(new Date("2026-12-08T09:20:00Z"));
    expect(again.skillScores).toEqual(after.skillScores);
  });

  it("gathers accent drill scores and ignores lines outside the window", async () => {
    await localWrite("attempts", { id: "a1", context: "drill", prompt: "妈妈", responseText: "", scores: { accent: 90 }, ref: "accent:ad-half-third:1", createdAt: "2026-12-08T08:00:00.000Z" });
    await localWrite("attempts", { id: "a2", context: "scene", prompt: "p", responseText: "好", scores: { chars: 1, structures: 0, quality: 1 }, createdAt: "2026-11-01T08:00:00.000Z" });
    const ev = await gatherEvidence("2026-12-01T00:00:00.000Z", "2026-12-09T00:00:00.000Z");
    expect(ev.accent).toEqual([90]);
    expect(ev.lines).toEqual([]);
  });
});
