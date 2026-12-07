/**
 * Placement results → the initial learner model (spec 6.1: "Output: initial
 * learner_model, first error_log entries").
 *
 * Every part of placement is skippable, so each skill is only overwritten when we
 * actually measured it; anything skipped keeps the previous value (the spec-based
 * defaults in DEFAULT_LEARNER_MODEL on a fresh install). Pure, so the mapping is
 * unit-tested and the Narrator summary can be rendered from the same numbers.
 *
 * Score scales (0-100, 50 ≈ a typical B1 learner):
 *  - listening: 25 + 20/25/30 for the B1−/B1/B1+ clips (harder clips weigh more).
 *  - reading: 60% the two questions (30 / 55 / 80), 40% vocabulary coverage
 *    (vocab / 60, so 3,000 words ≈ 50), since reading speed rides on known words.
 *  - speaking: mean of the rater's fluency, grammar range and vocabulary; fluency,
 *    complexity (= grammar range) and register come straight from the rater.
 *  - accent: mean of the read-aloud accent scores (our tone grader, + Azure if live).
 * Level band: from the word grid, then nudged one step down if the measured
 * listening/reading/speaking average is under 40, or up if it is 85+.
 */
import type { FeedbackItem, LearnerModel, LevelBand } from "@/lib/schemas";
import { errorSignature, isLoggable } from "@/lib/feedback/signature";
import type { VocabEstimate } from "./estimate";
import type { SpeakingEstimate } from "./speaking";

export type ListeningAnswer = { id: string; difficulty: "B1-" | "B1" | "B1+"; choice: string; correct: boolean };
export type ReadingAnswer = { id: string; choice: string; correct: boolean };
export type SpeakingResult = {
  promptId: string;
  prompt: string;
  transcript: string;
  via: "voice" | "text";
  durationSec?: number;
  estimate: SpeakingEstimate;
  turnItems: FeedbackItem[]; // from the Feedback Engine's turn check
  praise?: string;
};
export type AccentResult = { id: string; zh: string; score: number | null; tone: number | null; azure?: number; weakTargets: string[]; tip: string };
export type GridSummary = Pick<VocabEstimate, "vocab" | "hskBand" | "levelBand" | "falseAlarmRate" | "lowConfidence" | "known">;

export type PlacementResults = {
  grid?: GridSummary;
  listening: ListeningAnswer[];
  reading: ReadingAnswer[];
  speaking?: SpeakingResult;
  accent: AccentResult[];
};

export const EMPTY_RESULTS: PlacementResults = { listening: [], reading: [], accent: [] };

const BANDS: LevelBand[] = ["A2", "B1", "B1+", "B2", "B2+", "C1"];
const LISTEN_WEIGHT: Record<ListeningAnswer["difficulty"], number> = { "B1-": 20, B1: 25, "B1+": 30 };
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export function listeningScore(a: ListeningAnswer[]): number | undefined {
  if (a.length === 0) return undefined;
  return clamp(25 + a.reduce((s, x) => s + (x.correct ? LISTEN_WEIGHT[x.difficulty] : 0), 0));
}

export function readingScore(a: ReadingAnswer[], vocab?: number): number | undefined {
  if (a.length === 0) return undefined;
  const q = 30 + (25 * a.filter((x) => x.correct).length * 2) / a.length;
  return vocab === undefined ? clamp(q) : clamp(0.6 * q + 0.4 * Math.min(100, vocab / 60));
}

export function accentScoreOf(a: AccentResult[]): number | undefined {
  const m = mean(a.map((x) => x.score).filter((x): x is number => x !== null));
  return m === undefined ? undefined : clamp(m);
}

export function shiftBand(b: LevelBand, by: number): LevelBand {
  return BANDS[Math.max(0, Math.min(BANDS.length - 1, BANDS.indexOf(b) + by))]!;
}

/** The speaking items worth logging: rater + turn check, deduped, real errors first, max 3. */
export function placementErrorItems(s: SpeakingResult | undefined): FeedbackItem[] {
  if (!s) return [];
  const seen = new Set<string>();
  const out: FeedbackItem[] = [];
  for (const it of [...s.estimate.items, ...s.turnItems].sort((a, b) => a.severity - b.severity || b.confidence - a.confidence)) {
    const k = errorSignature(it);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out.slice(0, 3);
}

/** Weak-point ids the Narrator and planners understand (server/story/narrator WEAK_NAMES). */
function weakPointFor(it: FeedbackItem): string {
  if (it.category === "register") return "male_register";
  if (it.category === "complexity") return "complex_sentences";
  return it.pattern_id ?? it.sound ?? `${it.category}:${errorSignature(it).split(":").slice(1).join(":")}`;
}

const ACCENT_IDS = new Set(["half_third", "neutral_tone", "n_ng", "u_umlaut", "aspiration", "third_sandhi", "tone2_tone3", "yi_bu_sandhi", "e_vowel", "apical_i"]);
const SPEAKING_IDS = new Set(["complex_sentences", "male_register"]);

/**
 * At or above this false-alarm rate (he ticked half the made-up words) the grid tells
 * us nothing about his vocabulary, so it doesn't overwrite the prior estimate.
 */
export const INVALID_GRID_FA = 0.5;

/** The grid result, if it is trustworthy enough to use. */
export function usableGrid(r: PlacementResults): GridSummary | undefined {
  return r.grid && r.grid.falseAlarmRate < INVALID_GRID_FA ? r.grid : undefined;
}

export function buildLearnerModel(r: PlacementResults, prev: LearnerModel, now = new Date()): LearnerModel {
  const s = { ...prev.skillScores };
  const grid = usableGrid(r);
  const listening = listeningScore(r.listening);
  const reading = readingScore(r.reading, grid?.vocab);
  const sk = r.speaking?.estimate.skills;
  const accent = accentScoreOf(r.accent);
  if (listening !== undefined) s.listening = listening;
  if (reading !== undefined) s.reading = reading;
  if (sk) {
    s.speaking = clamp((sk.fluency + sk.grammarRange + sk.vocabulary) / 3);
    s.fluency = sk.fluency;
    s.complexity = sk.grammarRange;
    s.register = sk.register;
  }
  if (accent !== undefined) s.accent = accent;

  let band = grid?.levelBand ?? prev.estLevel;
  const measured = mean([listening, reading, sk ? s.speaking : undefined].filter((x): x is number => x !== undefined));
  if (measured !== undefined && measured < 40) band = shiftBand(band, -1);
  if (measured !== undefined && measured >= 85) band = shiftBand(band, 1);

  // Weak points: what placement actually saw first, then gaps in the scores, then the
  // previous ones for areas placement didn't measure (skipped parts keep their prior).
  const weak: string[] = [];
  for (const a of r.accent) weak.push(...a.weakTargets);
  for (const it of placementErrorItems(r.speaking).filter(isLoggable)) weak.push(weakPointFor(it));
  if (sk && s.complexity < 55) weak.push("complex_sentences");
  if (sk && s.register < 60) weak.push("male_register");
  if (listening !== undefined && listening < 50) weak.push("fast_speech");
  for (const w of prev.weakPoints) {
    if (ACCENT_IDS.has(w) && r.accent.length > 0) continue;
    if (SPEAKING_IDS.has(w) && sk) continue;
    weak.push(w);
  }

  return {
    ...prev,
    estLevel: band,
    hskBand: grid?.hskBand ?? prev.hskBand,
    knownWordCount: grid?.vocab ?? prev.knownWordCount,
    skillScores: s,
    weakPoints: [...new Set(weak)].slice(0, 8),
    structuresUsed: [...new Set([...prev.structuresUsed, ...(r.speaking?.estimate.structuresUsed ?? [])])],
    updatedAt: now.toISOString(),
  };
}
