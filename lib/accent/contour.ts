/**
 * Pitch-contour preparation for the Accent Lab: run pitchy over a recording with a
 * window sized for syllables, convert to semitones, and repair the classic pitch
 * tracker failures before anything is graded or drawn:
 *  - octave jumps (the tracker locks onto the 2nd harmonic or a subharmonic for a few
 *    frames, so the contour leaps ±12 semitones and back),
 *  - isolated "voiced" blips in silence or inside an unvoiced initial (s, sh, x, h…),
 *  - frame-to-frame jitter.
 *
 * Everything here is pure, so it runs in Node tests on synthetic sine glides as well
 * as in the browser on the microphone recording.
 */
import { median, pitchContour, type PitchPoint } from "@/lib/audio/pitch";

/** One frame of a cleaned contour, in semitones relative to `ref` Hz (null = unvoiced). */
export type StPoint = { t: number; st: number | null };

export type CleanContour = { refHz: number; points: StPoint[] };

/**
 * Pitch track tuned for speech syllables. pitchy needs a window of about two pitch
 * periods at the lowest pitch (60 Hz → 33 ms); ~40 ms keeps each frame inside one
 * syllable. We round to the nearest power of two (512 at 16 kHz, 2048 at 48 kHz).
 */
export function extractContour(samples: Float32Array, sampleRate: number, opts: { hopMs?: number } = {}): PitchPoint[] {
  const target = sampleRate * 0.04;
  const windowSize = 2 ** Math.round(Math.log2(target));
  return pitchContour(samples, sampleRate, { windowSize, hopMs: opts.hopMs ?? 10, minClarity: 0.8, minHz: 60, maxHz: 500 });
}

export function percentile(xs: number[], p: number): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, (s.length - 1) * p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo]! + (s[hi]! - s[lo]!) * (idx - lo);
}

/**
 * Convert to semitones and repair octave errors, blips and jitter.
 * `refHz` lets the caller pin semitone 0 to the speaker's long-term median (stored
 * baseline); otherwise the utterance median is used.
 */
export function cleanContour(points: PitchPoint[], opts: { refHz?: number } = {}): CleanContour {
  const voicedHz = points.filter((p) => p.hz !== null).map((p) => p.hz!);
  const refHz = opts.refHz ?? (voicedHz.length ? median(voicedHz) : 0);
  if (!refHz) return { refHz: 0, points: points.map((p) => ({ t: p.t, st: null })) };

  let st: (number | null)[] = points.map((p) => (p.hz ? 12 * Math.log2(p.hz / refHz) : null));

  // 1) Octave repair. Compare each frame with the median of its voiced neighbours
  //    (±7 frames ≈ ±70 ms). Real tones move at most ~5 st inside that window, while
  //    an octave error is a 12 st jump, so an 8 st threshold separates them cleanly.
  //    Two passes handle runs of several wrong frames.
  for (let pass = 0; pass < 2; pass++) {
    const next = [...st];
    for (let i = 0; i < st.length; i++) {
      const v = st[i];
      if (v === null || v === undefined) continue;
      const win: number[] = [];
      for (let j = Math.max(0, i - 7); j <= Math.min(st.length - 1, i + 7); j++) {
        const w = st[j];
        if (j !== i && w !== null && w !== undefined) win.push(w);
      }
      if (win.length < 3) continue;
      const m = median(win);
      let fixed = v;
      while (fixed - m > 8) fixed -= 12;
      while (m - fixed > 8) fixed += 12;
      next[i] = fixed;
    }
    st = next;
  }

  // 2) Utterance-level outliers: anything still beyond ±15 st of the centre is junk.
  const centre = median(st.filter((x): x is number => x !== null));
  st = st.map((x) => (x !== null && Math.abs(x - centre) > 15 ? null : x));

  // 3) Drop voiced runs shorter than 3 frames: blips inside fricatives or silence.
  let i = 0;
  while (i < st.length) {
    if (st[i] === null) { i++; continue; }
    let j = i;
    while (j < st.length && st[j] !== null) j++;
    if (j - i < 3) for (let k = i; k < j; k++) st[k] = null;
    i = j;
  }

  // 4) Median-of-5 smoothing inside voiced runs (never bridges unvoiced gaps).
  const smoothed = st.map((v, idx) => {
    if (v === null) return null;
    const win: number[] = [];
    for (let j = idx - 2; j <= idx + 2; j++) {
      const w = st[j];
      if (w !== null && w !== undefined) win.push(w);
    }
    return median(win);
  });

  return { refHz, points: points.map((p, idx) => ({ t: p.t, st: smoothed[idx] ?? null })) };
}

/**
 * The speaker's pitch range in this utterance (5th to 95th percentile, semitones).
 * Used by the tone grader for "high" vs "low" and by the Intonation screen.
 */
export function pitchRange(points: StPoint[]): { low: number; high: number; span: number; median: number } {
  const v = points.filter((p) => p.st !== null).map((p) => p.st!);
  if (v.length === 0) return { low: 0, high: 0, span: 0, median: 0 };
  const low = percentile(v, 0.05);
  const high = percentile(v, 0.95);
  return { low, high, span: high - low, median: median(v) };
}

/** Voiced-frame median in Hz, for updating the speaker's stored baseline. */
export function medianHz(points: PitchPoint[]): number {
  return median(points.filter((p) => p.hz !== null).map((p) => p.hz!));
}
