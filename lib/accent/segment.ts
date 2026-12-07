/**
 * Energy-based syllable splitter. When Azure word timings are not available (mock
 * mode, offline, or a model clip we decoded ourselves) we still need to know which
 * stretch of the recording belongs to which character, so the tone grader can judge
 * each syllable and the tuner can align Ivan's contour with the model's.
 *
 * Method (we know N, the number of characters, from the reference text):
 *  1. Short-time energy in dB (25 ms window, 10 ms hop), lightly smoothed.
 *  2. Speech span = first..last frame above an adaptive threshold.
 *  3. Candidate boundaries: silent gaps (strongest), then energy valleys (a consonant
 *     closure or the dip between vowels), with a bonus where pitch stops (an
 *     unvoiced initial like s/sh/x/h/p/t/k sits at a syllable start).
 *  4. Greedily keep the N-1 strongest candidates that are not too close to each other;
 *     if there are too few, split the longest segment in half.
 *  5. Trim leading/trailing silence from each segment.
 * Mandarin is close to syllable-timed with clear onsets, which is why this simple
 * approach works far better than it would for English.
 */
import type { StPoint } from "./contour";

export type TimeSpan = { start: number; end: number }; // seconds

export type Envelope = { t: number[]; db: number[]; hop: number };

export function energyEnvelope(samples: Float32Array, sampleRate: number, opts: { hopMs?: number; winMs?: number } = {}): Envelope {
  const hop = Math.max(1, Math.round(((opts.hopMs ?? 10) / 1000) * sampleRate));
  const win = Math.max(hop, Math.round(((opts.winMs ?? 25) / 1000) * sampleRate));
  const t: number[] = [];
  const db: number[] = [];
  for (let start = 0; start + win <= samples.length; start += hop) {
    let sum = 0;
    for (let i = start; i < start + win; i++) sum += samples[i]! * samples[i]!;
    const rms = Math.sqrt(sum / win);
    t.push((start + win / 2) / sampleRate);
    db.push(Math.max(-100, 20 * Math.log10(rms + 1e-10)));
  }
  // Moving average over 3 frames removes single-frame flicker without blurring onsets.
  const sm = db.map((_, i) => {
    let s = 0, n = 0;
    for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < db.length) { s += db[j]!; n++; }
    return s / n;
  });
  return { t, db: sm, hop: hop / sampleRate };
}

type Candidate = { frame: number; score: number };

/**
 * Split a recording into exactly `n` syllable spans (or [] if there is no speech).
 * `pitch` (optional) is the cleaned contour; it adds the unvoiced-initial bonus.
 */
export function splitSyllables(samples: Float32Array, sampleRate: number, n: number, pitch?: StPoint[]): TimeSpan[] {
  return splitEnvelope(energyEnvelope(samples, sampleRate), n, pitch);
}

export function splitEnvelope(env: Envelope, n: number, pitch?: StPoint[]): TimeSpan[] {
  const { t, db } = env;
  if (n <= 0 || db.length === 0) return [];
  const peak = Math.max(...db);
  const sorted = [...db].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)]!;
  // Adaptive threshold: 30 dB under the peak, but well above a noisy floor.
  const thr = Math.max(peak - 30, floor + 0.25 * (peak - floor));
  const speech = db.map((d) => d > thr);
  const first = speech.indexOf(true);
  const last = speech.lastIndexOf(true);
  if (first < 0 || last - first < 2) return [];

  const voicedAt = (time: number): boolean | null => {
    if (!pitch || pitch.length === 0) return null;
    // Nearest pitch frame (pitch frames are on a similar 10 ms grid).
    let lo = 0, hi = pitch.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pitch[mid]!.t < time) lo = mid + 1; else hi = mid; }
    return pitch[lo]!.st !== null;
  };

  const candidates: Candidate[] = [];
  // a) Silent gaps inside the speech span: one candidate at each gap's centre.
  let i = first;
  while (i <= last) {
    if (speech[i]) { i++; continue; }
    let j = i;
    while (j <= last && !speech[j]) j++;
    candidates.push({ frame: Math.floor((i + j - 1) / 2), score: 100 + (j - i) });
    i = j;
  }
  // b) Energy valleys among speech frames: depth below the lower of the two
  //    surrounding peaks (within 250 ms each side).
  const reach = 25;
  for (let k = first + 2; k <= last - 2; k++) {
    if (!speech[k]) continue;
    let isMin = true;
    for (let j = k - 3; j <= k + 3; j++) {
      if (j === k || j < first || j > last) continue;
      if (db[j]! < db[k]! || (db[j] === db[k] && j < k)) { isMin = false; break; }
    }
    if (!isMin) continue;
    let left = -Infinity, right = -Infinity;
    for (let j = Math.max(first, k - reach); j < k; j++) left = Math.max(left, db[j]!);
    for (let j = k + 1; j <= Math.min(last, k + reach); j++) right = Math.max(right, db[j]!);
    let score = Math.min(left, right) - db[k]!;
    if (score < 1.5) continue; // too shallow to be a syllable boundary
    // Unvoiced frame between voiced stretches: very likely an initial consonant.
    const v = voicedAt(t[k]!);
    if (v === false) score += 6;
    candidates.push({ frame: k, score });
  }
  // c) Voicing breaks inside loud stretches (fricative initials are loud but unvoiced):
  //    the start of each voiced run after an unvoiced run is a syllable onset region.
  if (pitch && pitch.length > 0) {
    for (let k = first + 1; k <= last; k++) {
      if (!speech[k]) continue;
      if (voicedAt(t[k]!) === true && voicedAt(t[k - 1]!) === false) {
        // Boundary goes a little before the voiced onset (into the consonant).
        let b = k - 1;
        while (b > first && speech[b] && voicedAt(t[b - 1]!) === false && k - b < 12) b--;
        candidates.push({ frame: b, score: 4 });
      }
    }
  }

  const spanFrames = last - first + 1;
  const minDist = Math.max(6, Math.round((0.3 * spanFrames) / n));
  const chosen: number[] = [];
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (chosen.length >= n - 1) break;
    if (c.frame - first < minDist || last - c.frame < minDist) continue;
    if (chosen.some((f) => Math.abs(f - c.frame) < minDist)) continue;
    chosen.push(c.frame);
  }
  chosen.sort((a, b) => a - b);

  // Too few boundaries (e.g. smooth connected speech): split the longest piece.
  while (chosen.length < n - 1) {
    const edges = [first, ...chosen, last + 1];
    let best = 0, bestLen = -1;
    for (let k = 0; k < edges.length - 1; k++) {
      const len = edges[k + 1]! - edges[k]!;
      if (len > bestLen) { bestLen = len; best = k; }
    }
    const mid = Math.floor((edges[best]! + edges[best + 1]!) / 2);
    if (bestLen < 2) break;
    chosen.push(mid);
    chosen.sort((a, b) => a - b);
  }

  const edges = [first, ...chosen, last + 1];
  const spans: TimeSpan[] = [];
  for (let k = 0; k < edges.length - 1; k++) {
    let s = edges[k]!;
    let e = edges[k + 1]! - 1;
    // Trim silence so a pause is not counted as part of the syllable's duration.
    while (s < e && !speech[s]) s++;
    while (e > s && !speech[e]) e--;
    spans.push({ start: t[s]! - env.hop / 2, end: t[e]! + env.hop / 2 });
  }
  return spans;
}

/** Use Azure per-character offsets (ms) when they are real (not mock placeholders). */
export function spansFromOffsets(syl: { offsetMs?: number; durationMs?: number }[]): TimeSpan[] | null {
  if (syl.length === 0) return null;
  const spans: TimeSpan[] = [];
  for (const s of syl) {
    if (s.offsetMs === undefined || s.durationMs === undefined || s.durationMs <= 0) return null;
    spans.push({ start: s.offsetMs / 1000, end: (s.offsetMs + s.durationMs) / 1000 });
  }
  return spans;
}
