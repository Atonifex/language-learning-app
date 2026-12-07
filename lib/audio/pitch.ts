/**
 * Pitch contour extraction with pitchy (McLeod pitch method), run in the browser on
 * recorded samples. Output is in semitones relative to the speaker's own median, so
 * Ivan's contour and a model voice of a different register can be drawn on one chart
 * (spec 6.7: "in semitones, normalized to his range").
 *
 * Azure does not grade tones for zh-CN (API_NOTES §3), so this contour is also the
 * input to our own tone grader (lib/audio/tones.ts).
 */
import { PitchDetector } from "pitchy";

export type PitchPoint = { t: number; hz: number | null; clarity: number };

export function pitchContour(samples: Float32Array, sampleRate: number, opts: { hopMs?: number; windowSize?: number; minClarity?: number; minHz?: number; maxHz?: number } = {}): PitchPoint[] {
  const windowSize = opts.windowSize ?? 2048;
  const hop = Math.max(1, Math.round(((opts.hopMs ?? 10) / 1000) * sampleRate));
  const detector = PitchDetector.forFloat32Array(windowSize);
  const out: PitchPoint[] = [];
  const minClarity = opts.minClarity ?? 0.85;
  const minHz = opts.minHz ?? 60;
  const maxHz = opts.maxHz ?? 500;
  for (let start = 0; start + windowSize <= samples.length; start += hop) {
    const frame = samples.subarray(start, start + windowSize);
    const [hz, clarity] = detector.findPitch(frame, sampleRate);
    const voiced = clarity >= minClarity && hz >= minHz && hz <= maxHz;
    out.push({ t: (start + windowSize / 2) / sampleRate, hz: voiced ? hz : null, clarity });
  }
  return out;
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Convert Hz to semitones relative to the voiced median (0 = speaker's centre). */
export function toSemitones(points: PitchPoint[]): { t: number; st: number | null }[] {
  const ref = median(points.filter((p) => p.hz !== null).map((p) => p.hz!));
  if (!ref) return points.map((p) => ({ t: p.t, st: null }));
  return points.map((p) => ({ t: p.t, st: p.hz ? 12 * Math.log2(p.hz / ref) : null }));
}

/** Light smoothing (median of 5) to remove octave jumps and jitter before drawing. */
export function smooth(points: { t: number; st: number | null }[]): { t: number; st: number | null }[] {
  return points.map((p, i) => {
    if (p.st === null) return p;
    const win = points.slice(Math.max(0, i - 2), i + 3).map((q) => q.st).filter((x): x is number => x !== null);
    return { t: p.t, st: median(win) };
  });
}
