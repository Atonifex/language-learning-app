/**
 * Idealised model contours built from tone templates. Used when no real model audio
 * can be analysed (mock mode, browser voice, offline): the tuner still draws the
 * shape a native would produce for each syllable, from the surface tones (3-3 sandhi
 * and half thirds already applied). Also used by tests and the e2e fixture script to
 * synthesise "perfect" pitch tracks and audio.
 */
import type { StPoint } from "./contour";
import type { TimeSpan } from "./segment";
import { TEMPLATES, type ExpectedSyllable, type FullShape } from "./tones";

export const TEMPLATE_RANGE = { low: -6, high: 6 }; // semitones around the speaker centre

/** Which template a surface tone uses. */
export function shapeFor(surface: ExpectedSyllable["surface"]): FullShape | "neutral" {
  switch (surface) {
    case "1": return "high";
    case "2": return "rising";
    case "3": return "dipping";
    case "half3": return "low";
    case "4": return "falling";
    case "0": return "neutral";
  }
}

/** Neutral tones have no shape of their own: their height follows the previous tone. */
export function neutralCurve(prev?: ExpectedSyllable["surface"]): number[] {
  switch (prev) {
    case "1": return [0.4, 0.36, 0.32, 0.28, 0.25];
    case "2": return [0.55, 0.52, 0.48, 0.44, 0.4];
    case "3": case "half3": return [0.55, 0.57, 0.58, 0.57, 0.55];
    case "4": return [0.22, 0.18, 0.14, 0.11, 0.08];
    default: return [0.4, 0.38, 0.36, 0.34, 0.32];
  }
}

export function curveFor(expected: ExpectedSyllable[], i: number): number[] {
  const s = shapeFor(expected[i]!.surface);
  return s === "neutral" ? neutralCurve(expected[i - 1]?.surface) : TEMPLATES[s];
}

/** Typical voiced durations (s) at normal speed. Full 3 is longest, neutral about half. */
export function durationFor(surface: ExpectedSyllable["surface"]): number {
  return surface === "0" ? 0.12 : surface === "3" ? 0.3 : surface === "half3" ? 0.2 : 0.24;
}

/** Interpolate a 5-point curve at fraction x (0..1). */
export function sampleCurve(curve: number[], x: number): number {
  const pos = Math.max(0, Math.min(1, x)) * (curve.length - 1);
  const i = Math.floor(pos);
  const j = Math.min(curve.length - 1, i + 1);
  return curve[i]! + (curve[j]! - curve[i]!) * (pos - i);
}

/**
 * Build a 10 ms contour (semitones) plus the syllable spans for an expected sequence.
 * `gap` = unvoiced gap between syllables (an initial consonant or a tiny pause).
 */
export function templateContour(expected: ExpectedSyllable[], opts: { rate?: number; gap?: number; hop?: number; lead?: number } = {}): { contour: StPoint[]; spans: TimeSpan[] } {
  const rate = opts.rate ?? 1;
  const hop = opts.hop ?? 0.01;
  const gap = (opts.gap ?? 0.05) / rate;
  const contour: StPoint[] = [];
  const spans: TimeSpan[] = [];
  let t = opts.lead ?? 0.1;
  const push = (st: number | null) => { contour.push({ t: Math.round(t * 1000) / 1000, st }); t += hop; };
  for (let k = 0; k < Math.round((opts.lead ?? 0.1) / hop); k++) contour.push({ t: k * hop, st: null });
  expected.forEach((_, i) => {
    const curve = curveFor(expected, i);
    const dur = durationFor(expected[i]!.surface) / rate;
    const frames = Math.max(3, Math.round(dur / hop));
    const start = t;
    for (let f = 0; f < frames; f++) {
      const h = sampleCurve(curve, f / (frames - 1));
      push(TEMPLATE_RANGE.low + h * (TEMPLATE_RANGE.high - TEMPLATE_RANGE.low));
    }
    spans.push({ start, end: t });
    if (i < expected.length - 1) for (let g = 0; g < Math.round(gap / hop); g++) push(null);
  });
  for (let k = 0; k < 10; k++) push(null);
  return { contour, spans };
}

/**
 * Render a contour as audio: a voiced tone (fundamental + two harmonics, like a
 * buzzy vowel) following the pitch, silence where unvoiced. Optional fricative noise
 * before syllables. Used by unit tests and to build the fake-microphone WAV for e2e.
 */
export function renderContour(contour: StPoint[], opts: { sampleRate?: number; refHz?: number; noiseBursts?: TimeSpan[]; seed?: number; harmonics?: boolean } = {}): Float32Array {
  const sr = opts.sampleRate ?? 16000;
  const ref = opts.refHz ?? 120;
  const hop = contour.length > 1 ? contour[1]!.t - contour[0]!.t : 0.01;
  const total = Math.ceil(((contour[contour.length - 1]?.t ?? 0) + hop) * sr);
  const out = new Float32Array(total);
  let phase = 0;
  let amp = 0;
  let rnd = opts.seed ?? 7;
  const rand = () => { rnd = (rnd * 1664525 + 1013904223) % 4294967296; return rnd / 4294967296; };
  for (let n = 0; n < total; n++) {
    const time = n / sr;
    const idx = Math.min(contour.length - 1, Math.max(0, Math.floor(time / hop)));
    const st = contour[idx]?.st ?? null;
    // 8 ms amplitude ramps avoid clicks that would look like energy valleys.
    const targetAmp = st === null ? 0 : 0.5;
    amp += (targetAmp - amp) * Math.min(1, 1 / (0.008 * sr));
    const hz = st === null ? ref : ref * 2 ** (st / 12);
    phase += (2 * Math.PI * hz) / sr;
    let v = Math.sin(phase);
    if (opts.harmonics) v = 0.6 * v + 0.3 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
    out[n] = amp * v;
  }
  for (const b of opts.noiseBursts ?? []) {
    for (let n = Math.floor(b.start * sr); n < Math.min(total, Math.floor(b.end * sr)); n++) out[n] = out[n]! + (rand() * 2 - 1) * 0.08;
  }
  return out;
}
