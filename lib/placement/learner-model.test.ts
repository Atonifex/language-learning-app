/**
 * Learner-model mapping and Narrator summary tests: measured skills overwrite,
 * skipped ones keep their prior, band nudges, weak points from evidence, error items
 * deduped and capped, and a summary that is specific (his numbers, his sentence).
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_LEARNER_MODEL, type FeedbackItem } from "@/lib/schemas";
import { buildLearnerModel, EMPTY_RESULTS, listeningScore, placementErrorItems, readingScore, shiftBand, type PlacementResults, type SpeakingResult } from "./learner-model";
import { focusAreas, narratorSummary } from "./summary";

const NOW = new Date("2026-12-07T10:00:00Z");

const item = (p: Partial<FeedbackItem> = {}): FeedbackItem => ({
  category: "grammar", severity: 2, original: "他跑的很快。", corrected: "他跑得很快。", natural: "他跑得很快。",
  explanation_en: "Use 得 after a verb to say how it's done.", confidence: 0.9, acceptable_variants: [], ...p,
});

const speaking = (p: Partial<SpeakingResult> = {}): SpeakingResult => ({
  promptId: "weekend", prompt: "说说你的周末", transcript: "我周末去了超市。他跑的很快。我很累。", via: "text",
  estimate: { skills: { fluency: 48, grammarRange: 40, vocabulary: 55, register: 52 }, summary: "x", didWell: "Clear past tense with 了 in 「我周末去了超市」.", items: [item()], structuresUsed: ["shide"] },
  turnItems: [item({ original: "她说的非常好", corrected: "她说得非常好" }), item({ category: "word_choice", original: "很累", corrected: "挺累", severity: 3, explanation_en: "Upgrade." })],
  ...p,
});

const full: PlacementResults = {
  grid: { vocab: 2650, hskBand: 4, levelBand: "B1", falseAlarmRate: 0.1, lowConfidence: false, known: { 1: 1, 2: 1, 3: 0.95, 4: 0.78, 5: 0.42, 6: 0.21, 7: 0.06 } },
  listening: [{ id: "L1", difficulty: "B1-", choice: "b", correct: true }, { id: "L2", difficulty: "B1", choice: "a", correct: true }, { id: "L3", difficulty: "B1+", choice: "a", correct: false }],
  reading: [{ id: "R1a", choice: "b", correct: true }, { id: "R1b", choice: "c", correct: true }],
  speaking: speaking(),
  accent: [
    { id: "A1", zh: "我想买两本好书。", score: 62, tone: 60, weakTargets: ["half_third"], tip: "Keep 本 low and short: a half third." },
    { id: "A2", zh: "朋友们都喜欢听他唱歌。", score: 80, tone: 80, weakTargets: [], tip: "Nice." },
  ],
};

describe("skill scores", () => {
  it("weights harder listening clips more", () => {
    expect(listeningScore([{ id: "a", difficulty: "B1+", choice: "x", correct: true }])).toBe(55);
    expect(listeningScore([{ id: "a", difficulty: "B1-", choice: "x", correct: true }])).toBe(45);
    expect(listeningScore([])).toBeUndefined();
  });
  it("blends reading questions with vocabulary", () => {
    expect(readingScore([{ id: "r", choice: "a", correct: true }, { id: "s", choice: "a", correct: true }])).toBe(80);
    expect(readingScore([{ id: "r", choice: "a", correct: true }, { id: "s", choice: "a", correct: true }], 3000)).toBe(68);
  });
  it("shifts bands within range", () => {
    expect(shiftBand("A2", -1)).toBe("A2");
    expect(shiftBand("B1", 1)).toBe("B1+");
  });
});

describe("buildLearnerModel", () => {
  it("maps every measured part into the model", () => {
    const m = buildLearnerModel(full, DEFAULT_LEARNER_MODEL, NOW);
    expect(m.knownWordCount).toBe(2650);
    expect(m.hskBand).toBe(4);
    expect(m.estLevel).toBe("B1");
    expect(m.skillScores.listening).toBe(70);
    expect(m.skillScores.speaking).toBe(48); // mean(48, 40, 55) rounded
    expect(m.skillScores.complexity).toBe(40);
    expect(m.skillScores.register).toBe(52);
    expect(m.skillScores.accent).toBe(71);
    // Evidence first (accent, then his speaking error), then score gaps; measured areas
    // drop their spec-default weak points (neutral_tone, n_ng were fine here).
    expect(m.weakPoints).toEqual(["half_third", "grammar:的>得", "complex_sentences", "male_register"]);
    expect(m.structuresUsed).toContain("shide");
    expect(m.updatedAt).toBe(NOW.toISOString());
  });

  it("keeps prior values for skipped parts", () => {
    const m = buildLearnerModel({ ...EMPTY_RESULTS, listening: full.listening }, DEFAULT_LEARNER_MODEL, NOW);
    expect(m.skillScores.listening).toBe(70);
    expect(m.skillScores.speaking).toBe(DEFAULT_LEARNER_MODEL.skillScores.speaking);
    expect(m.knownWordCount).toBe(DEFAULT_LEARNER_MODEL.knownWordCount);
    expect(m.weakPoints).toEqual(expect.arrayContaining(["half_third", "complex_sentences"]));
  });

  it("nudges the band down when measured skills are low", () => {
    const weak: PlacementResults = { ...full, listening: full.listening.map((a) => ({ ...a, correct: false })), reading: full.reading.map((a) => ({ ...a, correct: false })), speaking: speaking({ estimate: { ...speaking().estimate, skills: { fluency: 20, grammarRange: 20, vocabulary: 25, register: 60 } } }) };
    expect(buildLearnerModel(weak, DEFAULT_LEARNER_MODEL, NOW).estLevel).toBe("A2");
  });
});

describe("invalid grid", () => {
  it("ignores a grid where he ticked half the traps and says so", () => {
    const r: PlacementResults = { ...full, grid: { ...full.grid!, vocab: 0, hskBand: 1, levelBand: "A2", falseAlarmRate: 0.6, lowConfidence: true } };
    const m = buildLearnerModel(r, DEFAULT_LEARNER_MODEL, NOW);
    expect(m.knownWordCount).toBe(DEFAULT_LEARNER_MODEL.knownWordCount);
    expect(m.hskBand).toBe(DEFAULT_LEARNER_MODEL.hskBand);
    const s = narratorSummary(r, m, { partnerName: "小雨", goals: ["family"], dailyMinutes: 15 });
    expect(s.lines[1]!.en).toMatch(/won't guess your vocabulary/);
  });
});

describe("placementErrorItems", () => {
  it("dedupes the same habit across rater and turn check, errors first, max 3", () => {
    const items = placementErrorItems(full.speaking);
    expect(items).toHaveLength(2); // 的/得 twice → once, plus the upgrade
    expect(items[0]!.severity).toBe(2);
    expect(placementErrorItems(undefined)).toEqual([]);
  });
});

describe("narratorSummary", () => {
  const m = buildLearnerModel(full, DEFAULT_LEARNER_MODEL, NOW);
  const s = narratorSummary(full, m, { partnerName: "阿梅", goals: ["family", "travel"], dailyMinutes: 15 });

  it("is specific: his word count, his level and his partner's name from settings", () => {
    const en = s.lines.map((l) => l.en).join(" ");
    expect(en).toContain("2,650 words");
    expect(en).toContain("42% of HSK 5");
    expect(en).toContain("B1");
    expect(en).toContain("阿梅");
    expect(en).not.toMatch(/good job/i);
  });

  it("gives exactly three distinct focus areas, led by his own sentence", () => {
    expect(s.focus).toHaveLength(3);
    expect(new Set(s.focus.map((f) => f.id)).size).toBe(3);
    expect(s.focus[0]!.said).toContain("跑的很快");
    expect(s.focus[1]!.id).toBe("half_third");
  });

  it("still gives three things when everything was skipped", () => {
    const f = focusAreas(EMPTY_RESULTS);
    expect(f.map((x) => x.id)).toEqual(["complex_sentences", "male_register", "half_third"]);
    const skipped = narratorSummary(EMPTY_RESULTS, DEFAULT_LEARNER_MODEL, { partnerName: "小雨", goals: ["travel"], dailyMinutes: 10 });
    expect(skipped.lines.some((l) => l.en.includes("skipped"))).toBe(true);
    expect(skipped.lines.at(-1)!.en).toContain("Chengdu");
  });
});
