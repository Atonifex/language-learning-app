/**
 * Onboarding state tests: pure transitions (resume target, skip, done rule, no
 * regression from done to in-progress) and the kv round trip that sets
 * `onboarding.done` and the profile's onboardedAt (fake-indexeddb). Also covers
 * savePlacementOutcome, which the placement flow calls once at the summary.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db, kvGet } from "@/lib/local/db";
import { getLearnerModel, getProfile } from "@/lib/local/profile";
import { savePlacementOutcome } from "@/lib/placement/save";
import type { PlacementResults } from "@/lib/placement/learner-model";
import { DONE_KEY, initialState, isOnboardingDone, loadOnboarding, nextStep, resetStep, saveOnboarding, setNarratorCard, setStep, skipSection, updateOnboarding, updatePlacement } from "./onboarding-state";

describe("pure transitions", () => {
  it("resumes at the first unsettled required step", () => {
    let s = initialState(1);
    expect(nextStep(s)).toBe("narrator");
    s = setStep(s, "narrator", "skipped");
    expect(nextStep(s)).toBe("placement");
    s = setStep(s, "placement", "done");
    expect(nextStep(s)).toBeNull();
    expect(isOnboardingDone(s)).toBe(true);
  });

  it("does not need Sort the Pile to be done", () => {
    const s = setStep(setStep(initialState(), "narrator", "done"), "placement", "skipped");
    expect(s.steps.sort).toBe("todo");
    expect(isOnboardingDone(s)).toBe(true);
  });

  it("keeps the Narrator card and merges the draft", () => {
    let s = setNarratorCard(initialState(), 2, { partnerName: "阿梅" });
    s = setNarratorCard(s, 3, { goals: ["travel", "family"] });
    expect(s.narrator).toEqual({ card: 3, draft: { partnerName: "阿梅", goals: ["travel", "family"] } });
    expect(s.steps.narrator).toBe("in_progress");
    expect(setNarratorCard(s, 99).narrator.card).toBe(6);
  });

  it("opening a finished step doesn't mark it in progress again", () => {
    const s = setStep(initialState(), "placement", "done");
    expect(updatePlacement(s, { section: "summary" }).steps.placement).toBe("done");
  });

  it("skipping a section records it and moves on", () => {
    const s = skipSection(updatePlacement(initialState(), { section: "speaking" }), "speaking");
    expect(s.placement.section).toBe("readaloud");
    expect(s.placement.skipped).toEqual(["speaking"]);
  });

  it("redo resets only that step", () => {
    let s = setNarratorCard(initialState(), 4, { dailyMinutes: 10 });
    s = updatePlacement(s, { section: "reading" });
    const r = resetStep(s, "placement", 7);
    expect(r.placement.section).toBe("intro");
    expect(r.placement.seed).toBe(7);
    expect(r.narrator.card).toBe(4);
  });
});

describe("kv persistence", () => {
  beforeEach(() => { _useTestDb(`onb-${Math.random()}`); });

  it("round-trips and resumes mid-placement", async () => {
    await updateOnboarding((s) => updatePlacement(setStep(s, "narrator", "done"), { section: "listening", results: { listening: [{ id: "L1", difficulty: "B1-", choice: "b", correct: true }], reading: [], accent: [] } }));
    const back = await loadOnboarding();
    expect(back.steps.narrator).toBe("done");
    expect(back.steps.placement).toBe("in_progress");
    expect(back.placement.section).toBe("listening");
    expect(back.placement.results.listening).toHaveLength(1);
    expect(await kvGet(DONE_KEY, false)).toBe(false);
  });

  it("sets onboarding.done and onboardedAt once steps 1-2 are settled", async () => {
    await saveOnboarding(setStep(setStep(initialState(), "narrator", "done"), "placement", "skipped"));
    expect(await kvGet(DONE_KEY, false)).toBe(true);
    expect((await getProfile()).onboardedAt).toBeTruthy();
  });

  it("falls back to a fresh state for unknown versions", async () => {
    await db().kv.put({ key: "onboarding.state", value: { version: 0 } });
    expect((await loadOnboarding()).steps.narrator).toBe("todo");
  });
});

describe("savePlacementOutcome", () => {
  beforeEach(() => { _useTestDb(`place-${Math.random()}`); });

  const results: PlacementResults = {
    grid: { vocab: 2650, hskBand: 4, levelBand: "B1", falseAlarmRate: 0.1, lowConfidence: false, known: { 1: 1, 2: 1, 3: 0.95, 4: 0.78, 5: 0.42, 6: 0.21, 7: 0.06 } },
    listening: [], reading: [], accent: [],
    speaking: {
      promptId: "weekend", prompt: "说说你的周末", transcript: "他跑的很快。", via: "text",
      estimate: { skills: { fluency: 40, grammarRange: 35, vocabulary: 50, register: 70 }, summary: "s", didWell: "d", structuresUsed: [], items: [
        { category: "grammar", severity: 2, original: "他跑的很快。", corrected: "他跑得很快。", natural: "他跑得很快。", explanation_en: "Use 得 after a verb.", confidence: 0.9, acceptable_variants: [] },
      ] },
      turnItems: [],
    },
  };

  it("writes the learner model, the speaking attempt, first error-log entries and known words", async () => {
    const { model, logged } = await savePlacementOutcome(results, { knownWords: [{ zh: "环境", hsk: 3 }] });
    expect(model.knownWordCount).toBe(2650);
    expect((await getLearnerModel()).knownWordCount).toBe(2650);
    expect(logged).toHaveLength(1);
    const err = await db().errorLog.toArray();
    expect(err[0]!.source).toBe("placement");
    const att = await db().attempts.toArray();
    expect(att[0]!.ref).toBe("placement:speaking");
    expect((await db().lexicon.get("环境"))?.status).toBe("known");
  });

  it("doesn't trust ticks when the false-alarm rate is high", async () => {
    await savePlacementOutcome({ ...results, speaking: undefined, grid: { ...results.grid!, falseAlarmRate: 0.5 } }, { knownWords: [{ zh: "环境", hsk: 3 }] });
    expect(await db().lexicon.get("环境")).toBeUndefined();
  });
});
