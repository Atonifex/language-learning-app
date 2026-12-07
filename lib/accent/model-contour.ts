/**
 * Model (native) curves for the tuner, as pure functions: from decoded TTS samples
 * when available (pitchy + energy splitter, same pipeline as Ivan's recording), or
 * from the tone templates. If the real clip's syllable count can't be found (a very
 * smooth clip, a polyphone read differently) we still fall back to the template, so
 * the chart is never empty or misaligned.
 */
import { cleanContour, extractContour } from "./contour";
import { syllableCurves, type CurvePoint } from "./analyze";
import { TEMPLATE_RANGE, templateContour } from "./model";
import { splitSyllables } from "./segment";
import { heightScale, type ExpectedSyllable } from "./tones";

export type ModelCurves = { curves: CurvePoint[][]; source: "audio" | "template"; durations: number[] };

export function templateCurves(expected: ExpectedSyllable[]): ModelCurves {
  const { contour, spans } = templateContour(expected);
  return { curves: syllableCurves(contour, spans, TEMPLATE_RANGE), source: "template", durations: spans.map((s) => s.end - s.start) };
}

export function analyzeModel(expected: ExpectedSyllable[], decoded: { samples: Float32Array; sampleRate: number } | null): ModelCurves {
  if (!decoded) return templateCurves(expected);
  const clean = cleanContour(extractContour(decoded.samples, decoded.sampleRate));
  const spans = splitSyllables(decoded.samples, decoded.sampleRate, expected.length, clean.points);
  const voiced = clean.points.filter((p) => p.st !== null).length;
  if (spans.length !== expected.length || voiced < expected.length * 3) return templateCurves(expected);
  const scale = heightScale(clean.points, { syllableCount: expected.length });
  return { curves: syllableCurves(clean.points, spans, scale), source: "audio", durations: spans.map((s) => s.end - s.start) };
}
