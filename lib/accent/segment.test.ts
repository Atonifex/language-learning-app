/**
 * End-to-end tests on synthetic AUDIO: buzzy tones with pitch glides at 16 kHz, run
 * through pitchy (extractContour), the octave/blip cleaner, the energy splitter and
 * the tone grader. This is the same pipeline the browser runs on the microphone.
 */
import { describe, expect, it } from "vitest";
import { cleanContour, extractContour, pitchRange } from "./contour";
import { expectedSyllables } from "./expected";
import { renderContour, templateContour } from "./model";
import { energyEnvelope, splitEnvelope, splitSyllables, spansFromOffsets, type TimeSpan } from "./segment";
import { gradeTones } from "./tones";

const SR = 16000;

function synth(text: string, py?: string, opts: { gap?: number; fricatives?: boolean; harmonics?: boolean; rate?: number } = {}) {
  const exp = expectedSyllables(text, py);
  const { contour, spans } = templateContour(exp, { gap: opts.gap ?? 0.06, rate: opts.rate });
  // Fricative noise in the gap before every other syllable, like s/sh/x initials.
  const noiseBursts: TimeSpan[] = opts.fricatives ? spans.slice(1).filter((_, i) => i % 2 === 0).map((s) => ({ start: s.start - 0.05, end: s.start })) : [];
  const audio = renderContour(contour, { sampleRate: SR, refHz: 110, noiseBursts, harmonics: opts.harmonics });
  return { exp, spans, audio };
}

function analyse(audio: Float32Array, n: number) {
  const pts = extractContour(audio, SR);
  const clean = cleanContour(pts);
  const spans = splitSyllables(audio, SR, n, clean.points);
  return { clean, spans };
}

describe("splitSyllables on synthetic audio", () => {
  for (const [text, py] of [["我们", "wǒmen"], ["你好", "nǐ hǎo"], ["我觉得", "wǒ juéde"], ["我想去北京", undefined], ["今天天气很好", undefined]] as const) {
    it(`finds ${[...text].length} syllables in ${text} within 50 ms`, () => {
      const { exp, spans: truth, audio } = synth(text, py, { fricatives: true, harmonics: true });
      const { spans } = analyse(audio, exp.length);
      expect(spans).toHaveLength(exp.length);
      spans.forEach((s, i) => {
        expect(Math.abs(s.start - truth[i]!.start)).toBeLessThan(0.05);
        expect(Math.abs(s.end - truth[i]!.end)).toBeLessThan(0.05);
      });
    });
  }

  it("splits connected speech with no silent gaps at energy valleys", () => {
    // Build three vowels with a 30 ms amplitude dip (not silence) between them.
    const seg = 0.22;
    const dip = 0.03;
    const total = Math.round((3 * seg + 2 * dip + 0.2) * SR);
    const audio = new Float32Array(total);
    let phase = 0;
    for (let n = 0; n < total; n++) {
      const t = n / SR - 0.1;
      const k = Math.floor(t / (seg + dip));
      const local = t - k * (seg + dip);
      const inSyl = t >= 0 && k < 3 && local < seg;
      const amp = t < 0 || k >= 3 ? 0 : inSyl ? 0.5 * Math.min(1, local / 0.02, (seg - local) / 0.02) : 0.04;
      phase += (2 * Math.PI * 120) / SR;
      audio[n] = amp * Math.sin(phase);
    }
    const spans = splitSyllables(audio, SR, 3);
    expect(spans).toHaveLength(3);
    const truthStarts = [0.1, 0.1 + seg + dip, 0.1 + 2 * (seg + dip)];
    spans.forEach((s, i) => expect(Math.abs(s.start - truthStarts[i]!)).toBeLessThan(0.05));
  });

  it("merges to exactly N when there are more pauses than syllables, and splits when fewer", () => {
    const { audio } = synth("我想去北京", undefined);
    expect(splitSyllables(audio, SR, 3)).toHaveLength(3);
    expect(splitSyllables(audio, SR, 8)).toHaveLength(8);
  });

  it("returns [] for silence", () => {
    expect(splitSyllables(new Float32Array(SR), SR, 2)).toEqual([]);
    expect(splitEnvelope(energyEnvelope(new Float32Array(10), SR), 2)).toEqual([]);
  });

  it("uses real Azure offsets and rejects missing ones", () => {
    expect(spansFromOffsets([{ offsetMs: 100, durationMs: 200 }, { offsetMs: 300, durationMs: 150 }])).toEqual([{ start: 0.1, end: 0.3 }, { start: 0.3, end: 0.45 }]);
    expect(spansFromOffsets([{ offsetMs: 100 }])).toBeNull();
  });
});

describe("full pipeline: synthetic audio → pitchy → grader", () => {
  for (const [text, py] of [["我们", "wǒmen"], ["你好", "nǐ hǎo"], ["老师", "lǎoshī"], ["东西", "dōngxi"], ["不是", "bù shì"], ["我觉得很好", undefined], ["朋友", "péngyou"]] as const) {
    it(`${text}: native-shaped glides grade good`, () => {
      const { exp, audio } = synth(text, py, { fricatives: true, harmonics: true });
      const { clean, spans } = analyse(audio, exp.length);
      const rep = gradeTones({ contour: clean.points, spans, expected: exp });
      expect(rep.syllables.map((s) => s.verdict), JSON.stringify(rep.syllables.map((s) => [s.char, s.realized, s.features?.curve]))).toEqual(exp.map(() => "good"));
    });
  }

  it("pitch tracking recovers the template range (about 12 st)", () => {
    const { audio } = synth("今天天气很好", undefined);
    const r = pitchRange(cleanContour(extractContour(audio, SR)).points);
    expect(r.span).toBeGreaterThan(8);
    expect(r.span).toBeLessThan(14);
  });

  it("detects a rising-again half third in real audio", () => {
    // Say 你看 with a full 214 dip on 你 instead of the half third.
    const exp = expectedSyllables("你看", "nǐ kàn");
    const wrong = exp.map((e, i) => (i === 0 ? { ...e, surface: "3" as const } : e));
    const { contour } = templateContour(wrong, { gap: 0.06 });
    const audio = renderContour(contour, { sampleRate: SR, refHz: 110, harmonics: true });
    const { clean, spans } = analyse(audio, 2);
    const rep = gradeTones({ contour: clean.points, spans, expected: exp });
    expect(rep.syllables[0]!.verdict).not.toBe("good");
    expect(rep.tip).toMatch(/half third/);
  });

  it("works at 48 kHz too (device rate)", () => {
    const exp = expectedSyllables("我们", "wǒmen");
    const { contour } = templateContour(exp, { gap: 0.06 });
    const audio = renderContour(contour, { sampleRate: 48000, refHz: 110, harmonics: true });
    const pts = extractContour(audio, 48000);
    const clean = cleanContour(pts);
    const spans = splitSyllables(audio, 48000, 2, clean.points);
    const rep = gradeTones({ contour: clean.points, spans, expected: exp });
    expect(rep.toneAccuracy).toBe(100);
  });
});
