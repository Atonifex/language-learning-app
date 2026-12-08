/** Accent score aggregation, the attempt pipeline and persistence. */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb, db } from "@/lib/local/db";
import { analyzeAttempt, mergeColor } from "./analyze";
import { expectedSyllables } from "./expected";
import { checkIntonation, INTONATION_ITEMS } from "./intonation";
import { accentErrorLog, accentAttempts, getBaselineHz, saveAccentAttempt, saveListeningResult } from "./log";
import { renderContour, templateContour } from "./model";
import { accentScore, trendDelta, weeklySeries, weekStart } from "./score";

describe("accentScore", () => {
  it("weights and renormalises available parts", () => {
    expect(accentScore({ tone: 80, azure: 90 })).toBe(Math.round((0.45 * 80 + 0.4 * 90) / 0.85));
    expect(accentScore({ tone: 70 })).toBe(70);
    expect(accentScore({})).toBeNull();
    expect(accentScore({ tone: 150 })).toBe(100);
  });
});

describe("weeklySeries", () => {
  const now = new Date(2026, 11, 9, 12); // Wednesday
  const at = (daysAgo: number, scores: Record<string, number>, ref = "accent:ad-half-third:0") => ({
    ref, scores, createdAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 10).toISOString(),
  });
  it("buckets by Monday-start week, oldest first, with empty weeks", () => {
    expect(weekStart(now)).toBe("2026-12-07");
    const s = weeklySeries([at(0, { accent: 80 }), at(1, { accent: 70 }), at(8, { tone: 60 }), at(0, { accent: 10 }, "card:1")], { now, weeks: 4 });
    expect(s.map((p) => p.week)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"]);
    expect(s[3]).toMatchObject({ score: 75, n: 2 });
    expect(s[2]).toMatchObject({ score: 60, tone: 60, n: 1 });
    expect(s[0]).toMatchObject({ score: null, n: 0 });
    expect(trendDelta(s)).toBe(15);
  });
});

describe("mergeColor", () => {
  it("merges tone verdict with Azure accuracy", () => {
    expect(mergeColor("good", 95)).toBe("green");
    expect(mergeColor("good", 55)).toBe("red");
    expect(mergeColor("wrong", 95)).toBe("red");
    expect(mergeColor("close", undefined)).toBe("amber");
    expect(mergeColor("unclear", undefined)).toBe("none");
    expect(mergeColor(undefined, 75)).toBe("amber");
  });
});

describe("analyzeAttempt + saveAccentAttempt", () => {
  beforeEach(() => { _useTestDb(`accent-${Math.random()}`); });

  function clip(text: string, py?: string, wrongFirst = false) {
    const exp = expectedSyllables(text, py);
    const said = wrongFirst ? exp.map((e, i) => (i === 0 ? { ...e, surface: "3" as const } : e)) : exp;
    const { contour } = templateContour(said, { gap: 0.06 });
    return { exp, samples: renderContour(contour, { sampleRate: 16000, refHz: 110, harmonics: true }) };
  }

  it("ignores mock Azure timings and scores, keeps live ones", () => {
    const { exp, samples } = clip("我们", "wǒmen");
    const mockPron = { referenceText: "我们", recognizedText: "我们", accuracy: 50, fluency: 80, completeness: 100, overall: 50, syllables: exp.map((e, i) => ({ char: e.char, pinyin: e.pinyin, expectedTone: e.tone, accuracy: 50, errorType: "None" as const, offsetMs: i * 280, durationMs: 250 })), tip: "mock tip", items: [], mock: true };
    const a = analyzeAttempt({ samples, sampleRate: 16000, expected: exp, pron: mockPron });
    expect(a.spanSource).toBe("energy");
    expect(a.scores.azure).toBeUndefined();
    expect(a.scores.tone).toBe(100);
    expect(a.tip).not.toBe("mock tip");
    expect(a.colors).toEqual(["green", "green"]); // mock accuracy never colours characters
    const live = analyzeAttempt({ samples, sampleRate: 16000, expected: exp, pron: { ...mockPron, accuracy: 90, mock: false } });
    expect(live.spanSource).toBe("azure");
    expect(live.scores.azure).toBe(90);
    expect(live.colors).toEqual(["red", "red"]); // live per-syllable accuracy 50 → red
  });

  it("saves the attempt, logs a half-third error, and a later success", async () => {
    const bad = clip("你看", "nǐ kàn", true);
    const a = analyzeAttempt({ samples: bad.samples, sampleRate: 16000, expected: bad.exp });
    expect(a.tones.syllables[0]!.verdict).toBe("wrong");
    await saveAccentAttempt({ ref: "accent:ad-half-third:6", text: "你看", analysis: a, drillTarget: "half_third" });
    const rows = await accentAttempts();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.scores?.tone).toBeLessThan(100);
    expect(await db().syncQueue.count()).toBeGreaterThan(0);
    let log = await accentErrorLog();
    {
      expect(log[0]).toMatchObject({ key: "sound:half_third", status: "active", count: 1 });
      const good = clip("你看", "nǐ kàn");
      for (let k = 0; k < 3; k++) {
        await saveAccentAttempt({ ref: "accent:ad-half-third:6", text: "你看", analysis: analyzeAttempt({ samples: good.samples, sampleRate: 16000, expected: good.exp }), drillTarget: "half_third" });
      }
      log = await accentErrorLog();
      expect(log[0]).toMatchObject({ status: "improving", hitsSinceLastError: 3 });
    }
    expect(await getBaselineHz()).toBeGreaterThan(90); // 4 two-syllable clips → trusted baseline
  });

  it("listening results feed the error log", async () => {
    await saveListeningResult("n_ng", false, "心 vs 星");
    expect((await accentErrorLog())[0]).toMatchObject({ key: "sound:n_ng", count: 1 });
  });
});

describe("checkIntonation", () => {
  it("flags an English-style rise on 吗 and an over-wide range", () => {
    const item = INTONATION_ITEMS.find((i) => i.kind === "question_ma")!;
    const contour = Array.from({ length: 60 }, (_, i) => ({ t: i * 0.01, st: i < 40 ? 0 : (i - 40) * 0.5 }));
    const c = checkIntonation(item, 14, contour, [{ start: 0, end: 0.2 }, { start: 0.2, end: 0.4 }, { start: 0.4, end: 0.6 }]);
    expect(c.rangeVerdict).toBe("wide");
    expect(c.messages.join(" ")).toMatch(/English-style/);
  });
  it("accepts a light 吗 in band", () => {
    const item = INTONATION_ITEMS.find((i) => i.kind === "question_ma")!;
    const contour = Array.from({ length: 60 }, (_, i) => ({ t: i * 0.01, st: Math.sin(i / 6) * 3 }));
    const c = checkIntonation(item, 7, contour, [{ start: 0, end: 0.3 }, { start: 0.3, end: 0.59 }]);
    expect(c.rangeVerdict).toBe("in_band");
  });
});

describe("incomplete takes", () => {
  it("marks everything unclear instead of inventing errors when far too little was said", () => {
    const exp = expectedSyllables("微辣要得兄弟我先跟你说清楚成都的微辣也是辣的哦");
    const short = expectedSyllables("我们", "wǒmen");
    const { contour } = templateContour(short, { gap: 0.06 });
    const samples = renderContour(contour, { sampleRate: 16000, refHz: 110, harmonics: true });
    const a = analyzeAttempt({ samples, sampleRate: 16000, expected: exp });
    expect(a.tones.syllables.every((s) => s.verdict === "unclear")).toBe(true);
    expect(a.tip).toMatch(/only heard part/);
    expect(a.scores.accent).toBeNull();
  });
});
