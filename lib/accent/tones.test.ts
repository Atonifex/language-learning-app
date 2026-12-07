/**
 * Tone grader tests on synthetic pitch tracks: every tone shape, half thirds, 3-3
 * sandhi, neutral tones, noise, octave errors and unvoiced initials.
 */
import { describe, expect, it } from "vitest";
import type { PitchPoint } from "@/lib/audio/pitch";
import { cleanContour, type StPoint } from "./contour";
import { expectedSyllables } from "./expected";
import { curveFor, durationFor, sampleCurve, TEMPLATE_RANGE, templateContour } from "./model";
import type { TimeSpan } from "./segment";
import { gradeTones, shapeDistances, TEMPLATES, type ExpectedSyllable, type FullShape } from "./tones";

function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}

/**
 * Build a contour where syllable i follows `shapes[i]` (a template name, "ok" for the
 * correct template, or explicit 5-point curve) with optional duration override.
 */
function makeContour(expected: ExpectedSyllable[], shapes: (FullShape | "ok" | number[])[], opts: { durs?: (number | undefined)[]; noise?: number; seed?: number; unvoicedInitial?: number } = {}) {
  const hop = 0.01;
  const contour: StPoint[] = [];
  const spans: TimeSpan[] = [];
  const r = rng(opts.seed ?? 1);
  let t = 0;
  const push = (st: number | null) => { contour.push({ t, st }); t = Math.round((t + hop) * 1000) / 1000; };
  for (let k = 0; k < 10; k++) push(null);
  expected.forEach((e, i) => {
    const sh = shapes[i] ?? "ok";
    const curve = sh === "ok" ? curveFor(expected, i) : Array.isArray(sh) ? sh : TEMPLATES[sh];
    const dur = opts.durs?.[i] ?? durationFor(e.surface);
    const frames = Math.round(dur / hop);
    const start = t;
    // Unvoiced initial consonant (s, sh, x…): no pitch for a few frames.
    for (let k = 0; k < (opts.unvoicedInitial ?? 0); k++) push(null);
    for (let f = 0; f < frames; f++) {
      const h = sampleCurve(curve, f / (frames - 1));
      const st = TEMPLATE_RANGE.low + h * (TEMPLATE_RANGE.high - TEMPLATE_RANGE.low) + (opts.noise ? gauss(r) * opts.noise : 0);
      push(st);
    }
    spans.push({ start, end: t });
    for (let g = 0; g < 4; g++) push(null);
  });
  return { contour, spans };
}

const verdicts = (text: string, py?: string, shapes: (FullShape | "ok" | number[])[] = [], opts = {}) => {
  const exp = expectedSyllables(text, py);
  const { contour, spans } = makeContour(exp, shapes, opts);
  return gradeTones({ contour, spans, expected: exp });
};

describe("templates", () => {
  it("each template is closest to itself", () => {
    for (const s of Object.keys(TEMPLATES) as FullShape[]) {
      const d = shapeDistances(TEMPLATES[s]);
      const best = Object.entries(d).sort((a, b) => a[1] - b[1])[0]![0];
      expect(best).toBe(s);
    }
  });
});

describe("expected syllables", () => {
  it("uses authored pinyin for neutral tones the dictionary gets wrong", () => {
    expect(expectedSyllables("东西", "dōngxi").map((s) => s.surface)).toEqual(["1", "0"]);
    expect(expectedSyllables("东西", "dōngxī").map((s) => s.surface)).toEqual(["1", "1"]);
    expect(expectedSyllables("地道", "dìdao").map((s) => s.surface)).toEqual(["4", "0"]);
  });
  it("applies 3-3 sandhi and half thirds", () => {
    expect(expectedSyllables("你好", "nǐ hǎo").map((s) => s.surface)).toEqual(["2", "3"]);
    expect(expectedSyllables("我们", "wǒmen").map((s) => s.surface)).toEqual(["half3", "0"]);
    expect(expectedSyllables("展览馆", "zhǎnlǎnguǎn").map((s) => s.surface)).toEqual(["2", "2", "3"]);
    expect(expectedSyllables("老师").map((s) => s.surface)).toEqual(["half3", "1"]);
  });
  it("takes 一/不 sandhi from pinyin-pro when asked", () => {
    expect(expectedSyllables("一样", "yīyàng", { useSandhiFromLib: true }).map((s) => s.surface)).toEqual(["2", "4"]);
    expect(expectedSyllables("不对", "bù duì", { useSandhiFromLib: true }).map((s) => s.surface)).toEqual(["2", "4"]);
  });
  it("handles punctuation and capitals", () => {
    expect(expectedSyllables("你去吗？", "Nǐ qù ma?").map((s) => s.surface)).toEqual(["half3", "4", "0"]);
  });
});

describe("gradeTones on clean native-like contours", () => {
  const cases: [string, string | undefined][] = [
    ["我们", "wǒmen"], ["你好", "nǐ hǎo"], ["老师", "lǎoshī"], ["东西", "dōngxi"], ["每天", "měitiān"],
    ["可以", "kěyǐ"], ["美国", "Měiguó"], ["很大", "hěn dà"], ["我觉得", "wǒ juéde"], ["展览馆", "zhǎnlǎnguǎn"],
    ["朋友", "péngyou"], ["告诉", "gàosu"], ["四十四", "sìshísì"], ["糖", "táng"], ["躺", "tǎng"], ["是", "shì"], ["今天天气", undefined],
  ];
  for (const [text, py] of cases) {
    it(`${text} grades all good`, () => {
      const rep = verdicts(text, py);
      expect(rep.syllables.map((s) => s.verdict), JSON.stringify(rep.syllables.map((s) => [s.char, s.expected, s.realized, s.distances]))).toEqual(rep.syllables.map(() => "good"));
      expect(rep.toneAccuracy).toBe(100);
    });
  }
});

describe("gradeTones catches real errors with a specific tip", () => {
  it("full dip-and-rise where a half third is expected", () => {
    const rep = verdicts("你看", "nǐ kàn", ["dipping", "ok"], { durs: [0.3] });
    expect(rep.syllables[0]!.verdict).toBe("wrong");
    expect(rep.syllables[0]!.realized).toBe("dipping");
    expect(rep.tip).toMatch(/你 here is a half third tone: drop low and stay there/);
  });
  it("first of two thirds said as a third instead of rising", () => {
    const rep = verdicts("你好", "nǐ hǎo", ["low", "ok"]);
    expect(rep.syllables[0]!.verdict).not.toBe("good");
    expect(rep.syllables[0]!.tip).toMatch(/rising second tone/);
  });
  it("neutral tone said with full length and a full tone", () => {
    const rep = verdicts("东西", "dōngxi", ["ok", "high"], { durs: [undefined, 0.26] });
    expect(rep.syllables[1]!.verdict).toBe("wrong");
    expect(rep.tip).toMatch(/西 is neutral/);
  });
  it("fourth tone said level", () => {
    const rep = verdicts("是", "shì", [[0.8, 0.8, 0.8, 0.8, 0.8]]);
    expect(rep.syllables[0]!.realized).toBe("high");
    expect(rep.syllables[0]!.verdict).not.toBe("good");
    expect(rep.tip).toMatch(/fourth tone/);
  });
  it("second tone that dips first sounds like a third", () => {
    const rep = verdicts("美国", "Měiguó", ["ok", "dipping"], { durs: [undefined, 0.3] });
    expect(rep.syllables[1]!.verdict).not.toBe("good");
    expect(rep.syllables[1]!.realized).toBe("dipping");
  });
  it("first tone that falls", () => {
    const rep = verdicts("老师", "lǎoshī", ["ok", "falling"]);
    expect(rep.syllables[1]!.verdict).toBe("wrong");
    expect(rep.syllables[1]!.tip).toMatch(/first tone/);
  });
});

describe("robustness", () => {
  it("survives 0.6 st jitter across seeds", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const rep = verdicts("我觉得很好", undefined, [], { noise: 0.6, seed });
      expect(rep.toneAccuracy, `seed ${seed}`).toBeGreaterThanOrEqual(80);
    }
  });
  it("handles unvoiced initials (no pitch at syllable start)", () => {
    const rep = verdicts("是不是", undefined, [], { unvoicedInitial: 6 });
    expect(rep.syllables.every((s) => s.verdict === "good")).toBe(true);
  });
  it("repairs octave jumps from the pitch tracker", () => {
    const exp = expectedSyllables("我们去吃饭", undefined);
    const { contour, spans } = makeContour(exp, [], { noise: 0.3, seed: 3 });
    const r = rng(9);
    // Turn the contour back into Hz with 10% of voiced frames doubled or halved.
    const hz: PitchPoint[] = contour.map((p) => {
      if (p.st === null) return { t: p.t, hz: null, clarity: 0.2 };
      let f = 120 * 2 ** (p.st / 12);
      const x = r();
      if (x < 0.06) f *= 2; else if (x < 0.1) f /= 2;
      return { t: p.t, hz: f, clarity: 0.95 };
    });
    const clean = cleanContour(hz);
    const rep = gradeTones({ contour: clean.points, spans, expected: exp });
    expect(rep.syllables.map((s) => s.verdict)).toEqual(exp.map(() => "good"));
  });
  it("returns unclear (not wrong) when there is no pitch", () => {
    const exp = expectedSyllables("你好");
    const contour: StPoint[] = Array.from({ length: 60 }, (_, i) => ({ t: i * 0.01, st: null }));
    const rep = gradeTones({ contour, spans: [{ start: 0.1, end: 0.3 }, { start: 0.3, end: 0.5 }], expected: exp });
    expect(rep.syllables.every((s) => s.verdict === "unclear")).toBe(true);
    expect(rep.tip).toMatch(/couldn't hear/);
  });
  it("model template contour itself grades perfectly", () => {
    const exp = expectedSyllables("我想喝一点儿水");
    const { contour, spans } = templateContour(exp);
    const rep = gradeTones({ contour, spans, expected: exp });
    expect(rep.toneAccuracy).toBe(100);
  });
});
