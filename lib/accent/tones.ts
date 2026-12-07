/**
 * Tone grader. Azure gives no tone score for zh-CN (API_NOTES §3), so tones are
 * graded here from the pitch contour.
 *
 * For each syllable we:
 *  1. take its voiced frames (unvoiced initials have no pitch and are skipped) and
 *     drop the first 10% (the consonant drags the onset's pitch around),
 *  2. express pitch as a height 0..1 within the speaker's range (0 = bottom, 1 = top,
 *     the same idea as Chao's 1-5 tone letters),
 *  3. resample to 5 points and compare against templates for the five realised shapes
 *     (high level, rising, dipping, low, falling). The distance mixes SHAPE (mean
 *     removed, with an amplitude allowance because connected speech shrinks tones) and
 *     HEIGHT (weighted lower because range estimates from short clips are noisy),
 *  4. use duration relative to the utterance's full syllables for the neutral tone,
 *     and the previous syllable for where a neutral should sit,
 * then compare the realised shape with the expected *surface* tone (after 3-3 sandhi
 * and half-third rules, lib/zh/text.ts surfaceTones) and write one specific tip.
 *
 * Low-confidence "wrong" calls are downgraded to "close" (spec 6.6: below 0.6
 * confidence, show a suggestion, never an error).
 */
import type { SurfaceTone } from "@/lib/zh/text";
import { pitchRange, type StPoint } from "./contour";
import type { TimeSpan } from "./segment";

export type ToneShape = "high" | "rising" | "dipping" | "low" | "falling" | "neutral";
export type FullShape = Exclude<ToneShape, "neutral">;
export type Verdict = "good" | "close" | "wrong" | "unclear";

export type ExpectedSyllable = {
  char: string;
  pinyin: string;
  tone: 0 | 1 | 2 | 3 | 4; // citation tone (after 一/不 sandhi)
  surface: SurfaceTone; // what a native actually says here
};

export type SyllableFeatures = {
  voicedFrames: number;
  durMs: number; // voiced duration
  curve: number[]; // 5 heights 0..1 across the voiced part
  meanH: number;
  startH: number;
  endH: number;
  minH: number;
  movement: number; // max-min of the curve (0..1)
};

export type ToneVerdict = {
  index: number;
  char: string;
  pinyin: string;
  expected: SurfaceTone;
  realized: ToneShape | null;
  verdict: Verdict;
  confidence: number; // 0..1
  tip?: string;
  features?: SyllableFeatures;
  distances?: Record<FullShape, number>;
};

export type ToneReport = {
  syllables: ToneVerdict[];
  /** 0..100: good = 1, close = 0.5, wrong = 0, unclear excluded. */
  toneAccuracy: number;
  graded: number;
  rangeSt: number; // speaker's pitch span in this clip (p5..p95)
  tip: string;
};

/** Template heights (0 = bottom of range, 1 = top) at 5 evenly spaced points. */
export const TEMPLATES: Record<FullShape, number[]> = {
  high: [0.85, 0.85, 0.85, 0.85, 0.85], // tone 1: 55
  rising: [0.45, 0.46, 0.56, 0.74, 0.92], // tone 2: 35 (slight flat start, then up)
  dipping: [0.3, 0.12, 0.04, 0.22, 0.6], // full tone 3: 214
  low: [0.28, 0.14, 0.06, 0.03, 0.02], // half third: 21(1)
  falling: [0.95, 0.84, 0.62, 0.38, 0.15], // tone 4: 51
};

const SHAPES = Object.keys(TEMPLATES) as FullShape[];

/** Which realised shapes count as correct for each expected surface tone. */
const ACCEPT: Record<SurfaceTone, ToneShape[]> = {
  "1": ["high"],
  "2": ["rising"],
  // A phrase-final third tone is often clipped to a low tone by natives, so accept both.
  "3": ["dipping", "low"],
  half3: ["low"],
  "4": ["falling"],
  "0": ["neutral"],
};

const HEIGHT_WEIGHT = 0.4;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Distance from a 5-point height curve to each template (lower = closer). */
export function shapeDistances(curve: number[], heightWeight = HEIGHT_WEIGHT): Record<FullShape, number> {
  const m = mean(curve);
  const xc = curve.map((v) => v - m);
  const out = {} as Record<FullShape, number>;
  for (const s of SHAPES) {
    const tpl = TEMPLATES[s];
    const tm = mean(tpl);
    const tc = tpl.map((v) => v - tm);
    const tt = tc.reduce((a, v) => a + v * v, 0);
    // Allow the learner's tone to be 0.5x-1.6x the template's size: connected speech
    // shrinks movements, careful drills exaggerate them, both are fine.
    const a = tt > 1e-9 ? Math.min(1.6, Math.max(0.5, xc.reduce((acc, v, i) => acc + v * tc[i]!, 0) / tt)) : 1;
    const shapeD = Math.sqrt(mean(xc.map((v, i) => (v - a * tc[i]!) ** 2)));
    out[s] = shapeD + heightWeight * Math.abs(m - tm);
  }
  return out;
}

/** `trusted` = the heights mean something absolute (wide clip or known baseline). */
export type HeightScale = { low: number; high: number; trusted: boolean };

/**
 * Map semitones to 0..1 heights. With a wide enough clip we trust its own 5th-95th
 * percentiles (padded to at least 9 st, a modest male tone range); otherwise a ±6 st
 * window around the centre (the stored baseline if known, else the clip median).
 */
export function heightScale(points: StPoint[], opts: { baselineKnown?: boolean; syllableCount?: number } = {}): HeightScale {
  const r = pitchRange(points);
  if (r.span >= 6 && (opts.syllableCount ?? 2) >= 2) {
    let { low, high } = r;
    if (high - low < 9) {
      const pad = (9 - (high - low)) / 2;
      low -= pad;
      high += pad;
    }
    return { low, high, trusted: true };
  }
  const centre = opts.baselineKnown ? 0 : r.median;
  // A single syllable centred on its own median says nothing about high vs low, so
  // the grader then leans on shape alone (see heightWeight below).
  return { low: centre - 6, high: centre + 6, trusted: Boolean(opts.baselineKnown) };
}

/** Extract per-syllable features from the contour inside one time span. */
export function syllableFeatures(points: StPoint[], span: TimeSpan, scale: HeightScale): SyllableFeatures | null {
  const voiced = points.filter((p) => p.st !== null && p.t >= span.start && p.t <= span.end);
  if (voiced.length < 3) return null;
  // Skip the first 10% of voiced frames: consonant onset perturbation.
  const skip = Math.floor(voiced.length * 0.1);
  const use = voiced.slice(skip);
  const t0 = use[0]!.t;
  const t1 = use[use.length - 1]!.t;
  const dur = Math.max(1e-3, t1 - t0);
  const h = (st: number) => (st - scale.low) / Math.max(1e-6, scale.high - scale.low);
  // Sample the height at 5 evenly spaced moments (0, 25, 50, 75, 100% of the voiced
  // part) by linear interpolation in time, so gaps inside the syllable (a creaky
  // frame) don't bias a point, and the endpoints keep the true start and end pitch.
  const curve = [0, 0.25, 0.5, 0.75, 1].map((x) => {
    const target = t0 + x * dur;
    let k = 0;
    while (k < use.length - 1 && use[k + 1]!.t < target) k++;
    const a = use[k]!;
    const b = use[Math.min(use.length - 1, k + 1)]!;
    const frac = b.t > a.t ? Math.max(0, Math.min(1, (target - a.t) / (b.t - a.t))) : 0;
    return h(a.st! + (b.st! - a.st!) * frac);
  });
  const hop = voiced.length > 1 ? (voiced[voiced.length - 1]!.t - voiced[0]!.t) / (voiced.length - 1) : 0.01;
  return {
    voicedFrames: voiced.length,
    durMs: Math.round((voiced[voiced.length - 1]!.t - voiced[0]!.t + hop) * 1000),
    curve,
    meanH: mean(curve),
    startH: curve[0]!,
    endH: curve[4]!,
    minH: Math.min(...curve),
    movement: Math.max(...curve) - Math.min(...curve),
  };
}

function argmin(d: Record<FullShape, number>): { best: FullShape; second: FullShape } {
  const order = [...SHAPES].sort((a, b) => d[a] - d[b]);
  return { best: order[0]!, second: order[1]! };
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Grade every syllable of an utterance. `spans` must have one entry per expected syllable. */
export function gradeTones(input: {
  contour: StPoint[];
  spans: TimeSpan[];
  expected: ExpectedSyllable[];
  baselineKnown?: boolean;
}): ToneReport {
  const { contour, spans, expected } = input;
  const scale = heightScale(contour, { baselineKnown: input.baselineKnown, syllableCount: expected.length });
  const feats = expected.map((_, i) => (spans[i] ? syllableFeatures(contour, spans[i]!, scale) : null));

  // Typical full-syllable length in this clip, the yardstick for neutral tones.
  const fullDurs = feats.filter((f, i) => f && expected[i]!.surface !== "0").map((f) => f!.durMs);
  const allDurs = feats.filter((f): f is SyllableFeatures => f !== null).map((f) => f.durMs);
  const refDur = fullDurs.length ? median(fullDurs) : allDurs.length > 1 ? Math.max(...allDurs) : 240;

  const out: ToneVerdict[] = expected.map((e, i) => {
    const f = feats[i];
    const base = { index: i, char: e.char, pinyin: e.pinyin, expected: e.surface };
    if (!f) return { ...base, realized: null, verdict: "unclear" as const, confidence: 0 };
    const d = shapeDistances(f.curve, scale.trusted ? HEIGHT_WEIGHT : 0.1);
    const { best, second } = argmin(d);
    const coverage = clamp01(f.voicedFrames / 8);
    const durRatio = f.durMs / Math.max(1, refDur);
    const prev = i > 0 ? feats[i - 1] : null;

    if (e.surface === "0") {
      // Neutral tone: judged on length first (it should be clearly shorter), then on
      // not carrying a big full-tone movement of its own.
      const short = durRatio <= 0.8;
      const light = f.movement < 0.35;
      let verdict: Verdict = short && light ? "good" : durRatio <= 1.0 && light ? "close" : "wrong";
      // After a (half) third tone the neutral syllable sits HIGHER than the low
      // syllable before it; dropping it further is a classic learner pattern.
      const prevSurface = expected[i - 1]?.surface;
      if (verdict === "good" && prev && (prevSurface === "half3" || prevSurface === "3") && f.meanH < prev.endH - 0.1) verdict = "close";
      const confidence = coverage * (verdict === "good" ? 0.9 : 0.5 + 0.4 * clamp01(Math.abs(durRatio - 0.8) / 0.4));
      const realized: ToneShape = verdict === "good" ? "neutral" : best;
      return finalize({ ...base, realized, verdict, confidence, features: f, distances: d }, e, expected, i, durRatio);
    }

    // A full tone squeezed to a short, nearly flat blip has been swallowed.
    const swallowed = durRatio < 0.45 && f.movement < 0.2;
    const realized: ToneShape = swallowed ? "neutral" : best;
    let verdict: Verdict;
    let confidence: number;
    if (ACCEPT[e.surface].includes(realized)) {
      verdict = "good";
      confidence = coverage * (0.55 + 0.45 * clamp01((d[second] - d[best]) / 0.08));
    } else {
      const expShapes = ACCEPT[e.surface].filter((s): s is FullShape => s !== "neutral");
      const dExp = Math.min(...expShapes.map((s) => d[s]));
      const margin = swallowed ? 0.1 : dExp - d[best];
      verdict = margin < 0.05 ? "close" : "wrong";
      confidence = coverage * (0.4 + 0.6 * clamp01(margin / 0.12));
      // Spec: below 0.6 confidence it is a suggestion, never an error.
      if (verdict === "wrong" && confidence < 0.6) verdict = "close";
    }
    return finalize({ ...base, realized, verdict, confidence, features: f, distances: d }, e, expected, i, durRatio);
  });

  const graded = out.filter((s) => s.verdict !== "unclear");
  const pts = graded.reduce((a, s) => a + (s.verdict === "good" ? 1 : s.verdict === "close" ? 0.5 : 0), 0);
  const range = pitchRange(contour);
  return {
    syllables: out,
    toneAccuracy: graded.length ? Math.round((pts / graded.length) * 100) : 0,
    graded: graded.length,
    rangeSt: Math.round(range.span * 10) / 10,
    tip: overallTip(out, range.span),
  };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function finalize(v: ToneVerdict, e: ExpectedSyllable, all: ExpectedSyllable[], i: number, durRatio: number): ToneVerdict {
  v.confidence = Math.round(v.confidence * 100) / 100;
  if (v.verdict !== "good") v.tip = toneTip(v, e, all[i - 1], all[i + 1], durRatio);
  return v;
}

/** One specific, actionable sentence for a syllable that was not right. */
export function toneTip(v: Pick<ToneVerdict, "realized" | "verdict">, e: ExpectedSyllable, prev?: ExpectedSyllable, next?: ExpectedSyllable, durRatio = 1): string {
  const c = e.char;
  const r = v.realized;
  if (v.verdict === "unclear") return `I couldn't track the pitch on ${c}. Say it a bit louder and closer to the mic.`;
  switch (e.surface) {
    case "half3":
      if (r === "dipping") return `${c} here is a half third tone: drop low and stay there, no rise back up${next ? ` before ${next.char}` : ""}.`;
      if (r === "rising") return `${c} rose like a second tone. Here it is a half third: sink to the bottom of your voice and hold it.`;
      if (r === "high" || r === "falling") return `${c} here is a half third tone: start low, not high, and sink to the bottom of your voice.`;
      return `${c} here is a half third tone: low and level, a short drop to the floor of your range.`;
    case "3":
      if (r === "rising") return `${c} ends the phrase, so it is a full third tone: dip to the bottom first, then let it come up.`;
      return `${c} is a third tone: go right down to the bottom of your voice (a little rise at the very end is fine).`;
    case "2":
      if (e.tone === 3 && next?.tone === 3) return `${c} comes before another third tone, so it changes to a rising second tone: say it like a quick "huh?".`;
      if (r === "dipping" || r === "low") return `${c} is second tone: start the rise straight away; dipping first makes it sound like a third tone.`;
      if (r === "falling") return `${c} is second tone: it should go up, like a question "huh?", not down.`;
      if (r === "neutral") return `${c} got swallowed. Give it a full rising second tone.`;
      return `${c} is second tone: start mid and climb to the top; it stayed too level.`;
    case "1":
      if (r === "falling") return `${c} is first tone: hold it high and flat like a sustained note; it drooped.`;
      if (r === "rising") return `${c} is first tone: land on the high note directly, no scoop up from below.`;
      if (r === "low" || r === "dipping") return `${c} is first tone: pitch it high, near the top of your range, and keep it level.`;
      if (r === "neutral") return `${c} got swallowed. Give it its full length, high and level.`;
      return `${c} is first tone: high and level, like holding a note.`;
    case "4":
      if (r === "high") return `${c} is fourth tone: start at the top and drop all the way, like a firm "No!"; it stayed level.`;
      if (r === "rising") return `${c} is fourth tone: it should fall, not rise. Start high and drop hard.`;
      if (r === "low" || r === "dipping") return `${c} is fourth tone: start higher, from the top of your range, then drop.`;
      if (r === "neutral") return `${c} got swallowed. Give it a full, decisive fall.`;
      return `${c} is fourth tone: start high and drop fast.`;
    case "0": {
      const after = prev ? ` right after ${prev.char}` : "";
      if (durRatio > 0.8) return `${c} is neutral: make it about half as long and lighter, tucked in${after}.`;
      if (prev && (prev.tone === 3)) return `${c} is neutral after a low third tone, so it pops up a little higher, short and light.`;
      return `${c} is neutral: short and light, no tone movement of its own${after}.`;
    }
  }
}

/** Pick the single most useful tip for the whole attempt (spec: one specific tip). */
export function overallTip(syls: ToneVerdict[], rangeSt: number): string {
  // Ivan's known weak points first: half thirds, neutral tones, 3-3 sandhi.
  const priority = (v: ToneVerdict) => (v.expected === "half3" || v.expected === "0" ? 2 : v.expected === "2" ? 1 : 0);
  const issues = syls
    .filter((s) => s.verdict === "wrong" || s.verdict === "close")
    .sort((a, b) => (b.verdict === "wrong" ? 1 : 0) - (a.verdict === "wrong" ? 1 : 0) || priority(b) - priority(a) || b.confidence - a.confidence);
  if (issues[0]?.tip) return issues[0].tip;
  const unclear = syls.filter((s) => s.verdict === "unclear").length;
  if (syls.length > 0 && unclear >= Math.ceil(syls.length / 2)) return "I couldn't hear your pitch clearly. Find a quiet spot and hold the phone a bit closer.";
  if (syls.length >= 3 && rangeSt < 4) return `Tones are right but your pitch only moved ${rangeSt.toFixed(1)} semitones. Give the tones more room: about 6 to 10.`;
  const half = syls.find((s) => s.expected === "half3" && s.verdict === "good");
  if (half) return `Clean. Your half third on ${half.char} stayed low without rising, exactly how natives say it.`;
  const neutral = syls.find((s) => s.expected === "0" && s.verdict === "good");
  if (neutral) return `Clean. ${neutral.char} was short and light, a proper neutral tone.`;
  return "Clean tones. Next time, try it at full speed with the same shapes.";
}
