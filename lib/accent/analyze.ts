/**
 * One recorded attempt → everything the Accent Lab shows: cleaned contour, syllable
 * spans (Azure timings when live, our energy splitter otherwise), tone verdicts,
 * per-syllable colours merging our tone verdict with Azure accuracy, curves for the
 * tuner, one tip, and the numbers stored on the attempt for the weekly accent trend.
 *
 * Pure (no DOM, no fetch) so the whole pipeline is unit-testable on synthetic audio.
 */
import type { PronunciationResult } from "@/lib/schemas";
import { cleanContour, extractContour, medianHz, type StPoint } from "./contour";
import { splitSyllables, spansFromOffsets, type TimeSpan } from "./segment";
import { gradeTones, heightScale, type ExpectedSyllable, type HeightScale, type ToneReport, type Verdict } from "./tones";
import { accentScore } from "./score";

export type CurvePoint = { x: number; h: number | null }; // x: 0..1 inside the syllable
export type SylColor = "green" | "amber" | "red" | "none";

export type Pron = PronunciationResult & { mock?: boolean };

export type AttemptAnalysis = {
  expected: ExpectedSyllable[];
  contour: StPoint[];
  spans: TimeSpan[];
  spanSource: "azure" | "energy";
  tones: ToneReport;
  curves: CurvePoint[][];
  colors: SylColor[];
  accuracy: (number | undefined)[]; // Azure per-syllable accuracy, if any
  tip: string;
  medianHz: number; // this clip's voiced median, used to update the speaker baseline
  scores: { tone: number; azure?: number; fluency?: number; accent: number | null; rangeSt: number };
};

/** Per-syllable height curves (0..1 within the scale), with nulls where unvoiced. */
export function syllableCurves(contour: StPoint[], spans: TimeSpan[], scale: Pick<HeightScale, "low" | "high">): CurvePoint[][] {
  const span = Math.max(1e-6, scale.high - scale.low);
  return spans.map((s) => {
    const dur = Math.max(1e-3, s.end - s.start);
    return contour
      .filter((p) => p.t >= s.start && p.t <= s.end)
      .map((p) => ({ x: (p.t - s.start) / dur, h: p.st === null ? null : Math.max(-0.15, Math.min(1.15, (p.st - scale.low) / span)) }));
  });
}

/**
 * Colour for one character: our tone verdict merged with Azure's accuracy.
 * Red = a confident tone error or Azure < 60; amber = close / unsure / Azure < 80.
 */
export function mergeColor(verdict: Verdict | undefined, accuracy: number | undefined): SylColor {
  if ((verdict === undefined || verdict === "unclear") && accuracy === undefined) return "none";
  if (verdict === "wrong" || (accuracy !== undefined && accuracy < 60)) return "red";
  if (verdict === "close" || verdict === "unclear" || (accuracy !== undefined && accuracy < 80)) return "amber";
  return "green";
}

export function analyzeAttempt(input: {
  samples: Float32Array;
  sampleRate: number;
  expected: ExpectedSyllable[];
  pron?: Pron | null;
  baselineHz?: number;
}): AttemptAnalysis {
  const { samples, sampleRate, expected, pron } = input;
  const raw = extractContour(samples, sampleRate);
  const clean = cleanContour(raw, { refHz: input.baselineHz });
  // Azure offsets are only trusted when live: the mock invents evenly spaced timings.
  const live = pron && !pron.mock;
  const azureSpans = live ? spansFromOffsets(pron.syllables) : null;
  const spans = azureSpans && azureSpans.length === expected.length ? azureSpans : splitSyllables(samples, sampleRate, expected.length, clean.points);
  let tones = gradeTones({ contour: clean.points, spans, expected, baselineKnown: Boolean(input.baselineHz) });
  // Far too little speech for the sentence (under ~70 ms a syllable, or nothing at
  // all): he stopped early or the mic missed it. Grading slivers would invent errors.
  const spoken = spans.length ? spans[spans.length - 1]!.end - spans[0]!.start : 0;
  if (expected.length > 0 && spoken / expected.length < 0.07) {
    tones = {
      ...tones,
      syllables: tones.syllables.map((s) => ({ ...s, realized: null, verdict: "unclear" as const, confidence: 0, tip: undefined })),
      toneAccuracy: 0,
      graded: 0,
      tip: "I only heard part of the sentence. Say the whole line, then tap Stop.",
    };
  }
  const scale = heightScale(clean.points, { baselineKnown: Boolean(input.baselineHz), syllableCount: expected.length });
  const accuracy = expected.map((_, i) => (pron ? pron.syllables[i]?.accuracy : undefined));
  // Mock accuracy is made up, so it must not paint a correct syllable amber or red.
  const colors = expected.map((_, i) => mergeColor(tones.syllables[i]?.verdict, live ? accuracy[i] : undefined));

  // One tip: our tone tip whenever a tone is off. If tones are clean and live Azure
  // flags a weak syllable (a vowel or consonant problem pitch can't see), use its tip.
  const toneIssue = tones.syllables.some((s) => s.verdict === "wrong" || s.verdict === "close");
  const minAcc = Math.min(...accuracy.filter((a): a is number => a !== undefined), 100);
  const tip = !toneIssue && live && minAcc < 75 && pron.tip ? pron.tip : tones.tip;

  const azure = live ? pron.accuracy : undefined;
  return {
    expected,
    contour: clean.points,
    spans,
    spanSource: azureSpans ? "azure" : "energy",
    tones,
    curves: syllableCurves(clean.points, spans, scale),
    colors,
    accuracy,
    tip,
    medianHz: medianHz(raw),
    scores: {
      tone: tones.toneAccuracy,
      azure,
      fluency: live ? pron.fluency : undefined,
      accent: tones.graded > 0 || azure !== undefined ? accentScore({ tone: tones.graded > 0 ? tones.toneAccuracy : undefined, azure }) : null,
      rangeSt: tones.rangeSt,
    },
  };
}
