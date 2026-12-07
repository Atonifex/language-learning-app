/**
 * Unit tests for the Feedback Engine post-processing rules (spec 6.6 "Rules"):
 * ranking, the 3-item cap, the confidence threshold, variant handling, the register
 * lens, the 25-word cap and specific praise.
 */
import { describe, expect, it } from "vitest";
import type { FeedbackItem } from "@/lib/schemas";
import {
  applyConfidence, applyRegisterLens, ensureSpecificPraise, isGenericPraise, isValidVariant, postProcess,
  rankItems, suggestedRating, truncateWords, verdictFor,
} from "./rules";

const item = (p: Partial<FeedbackItem>): FeedbackItem => ({
  category: "grammar", severity: 2, original: "我去了商店昨天。", corrected: "我昨天去了商店。", natural: "我昨天去了商店。",
  explanation_en: "Time words go before the verb.", confidence: 0.9, acceptable_variants: [], ...p,
});

describe("ranking and cap", () => {
  it("orders meaning-breaking > unnatural > upgrade", () => {
    const ranked = rankItems([
      item({ severity: 3, category: "complexity", corrected: "a" }),
      item({ severity: 1, category: "tone", corrected: "b" }),
      item({ severity: 2, corrected: "c" }),
    ]);
    expect(ranked.map((i) => i.severity)).toEqual([1, 2, 3]);
  });

  it("caps at 3 items and keeps the most severe", () => {
    const items = [
      item({ severity: 3, category: "complexity", original: "因为下雨所以没去", corrected: "因为下雨没去" }),
      item({ severity: 3, category: "complexity", original: "我觉得好", corrected: "在我看来好" }),
      item({ severity: 2, original: "跑的快", corrected: "跑得快" }),
      item({ severity: 1, category: "tone", original: "卖咖啡", corrected: "买咖啡" }),
      item({ severity: 2, original: "二个", corrected: "两个" }),
    ];
    const out = postProcess(items);
    expect(out).toHaveLength(3);
    expect(out.map((i) => i.severity)).toEqual([1, 2, 2]);
  });

  it("dedupes items with the same error signature", () => {
    const out = postProcess([item({}), item({ explanation_en: "Same fix, other words." })]);
    expect(out).toHaveLength(1);
  });
});

describe("confidence threshold", () => {
  it("downgrades < 0.6 to a suggestion: severity 3, naturalness, prefixed", () => {
    const out = applyConfidence(item({ severity: 1, category: "tone", confidence: 0.4 }));
    expect(out.severity).toBe(3);
    expect(out.category).toBe("naturalness");
    expect(out.explanation_en.startsWith("Suggestion:")).toBe(true);
  });

  it("a low-confidence severity-1 item can never make the chip red", () => {
    const out = postProcess([item({ severity: 1, category: "tone", confidence: 0.5 })]);
    expect(verdictFor(out)).toBe("green");
  });

  it("leaves confident items alone", () => {
    expect(applyConfidence(item({ confidence: 0.6 })).severity).toBe(2);
  });

  it("halves confidence when the quoted original is not in what he said (never invent errors)", () => {
    const out = postProcess([item({ original: "他们去了北京", corrected: "他们去北京了", confidence: 0.9 })], { text: "我去了商店昨天。" });
    expect(out[0]!.explanation_en.startsWith("Suggestion:")).toBe(true);
  });
});

describe("valid variants", () => {
  it("drops items whose correction equals the original after normalisation", () => {
    expect(isValidVariant(item({ original: "你好！", corrected: "你好" }))).toBe(true);
    expect(postProcess([item({ original: "我很好。", corrected: "我很好" })])).toEqual([]);
  });

  it("drops items whose original is listed as an acceptable variant", () => {
    expect(postProcess([item({ original: "你吃了没？", corrected: "你吃饭了吗？", acceptable_variants: ["你吃了没"] })])).toEqual([]);
  });

  it("keeps an upgrade that leaves his sentence but offers a distinct advanced version", () => {
    const up = item({ severity: 3, category: "complexity", original: "因为下雨，所以没去。", corrected: "因为下雨，所以没去。", advanced: "之所以没去，是因为下雨。" });
    expect(postProcess([up])).toHaveLength(1);
  });

  it("drops corrections that only add or remove 吧/啊/呢/嘛 (everyone uses them)", () => {
    expect(postProcess([item({ category: "register", original: "我们走吧。", corrected: "我们走。" })])).toEqual([]);
  });
});

describe("register lens", () => {
  it("turns a cutesy-form 'error' into a register note", () => {
    const out = applyRegisterLens(item({ category: "grammar", severity: 1, original: "人家不想去。", corrected: "我不想去。", explanation_en: "Wrong pronoun." }));
    expect(out.category).toBe("register");
    expect(out.severity).toBe(3);
    expect(out.explanation_en.startsWith("Register note:")).toBe(true);
  });

  it("covers 啦~, 哒, 嗯嗯, doubled nouns and 么么哒", () => {
    for (const [o, c] of [["我知道啦~", "我知道了"], ["好哒", "好的"], ["嗯嗯", "嗯"], ["吃饭饭", "吃饭"], ["么么哒，晚安", "晚安"]] as const) {
      const out = postProcess([item({ category: "grammar", severity: 2, original: o, corrected: c })]);
      expect(out[0]?.category, o).toBe("register");
      expect(out[0]?.severity, o).toBe(3);
    }
  });

  it("does not touch unrelated errors in a sentence that happens to contain 人家", () => {
    const out = applyRegisterLens(item({ original: "人家都这么说了你就信吧", corrected: "人家都这么说了，你就信吧" }));
    expect(out.category).toBe("grammar");
  });

  it("register notes make the chip amber, never red", () => {
    expect(verdictFor(postProcess([item({ category: "grammar", severity: 1, original: "人家要嘛", corrected: "我要嘛" })]))).toBe("amber");
  });
});

describe("explanation word cap", () => {
  it("truncates to 25 words", () => {
    const long = Array.from({ length: 40 }, (_, i) => `w${i}`).join(" ");
    expect(truncateWords(long).split(/\s+/).length).toBe(25);
    const out = postProcess([item({ explanation_en: long })]);
    expect(out[0]!.explanation_en.split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("leaves short explanations unchanged", () => {
    expect(truncateWords("Short and clear.")).toBe("Short and clear.");
  });
});

describe("praise", () => {
  it("rejects generic praise", () => {
    for (const p of ["Good job!", "Great work", "Nice!", "", "Well done, keep it up!", "Good job! 很好"]) expect(isGenericPraise(p), p).toBe(true);
  });

  it("accepts specific praise", () => {
    expect(isGenericPraise("Nice use of 反正 to wave off the question")).toBe(false);
    expect(isGenericPraise("Good call on 「一本书」: the right measure word.")).toBe(false);
  });

  it("replaces generic praise with the fallback observation", () => {
    expect(ensureSpecificPraise("Good job!", () => "Nice 得 complement in 跑得很快")).toBe("Nice 得 complement in 跑得很快");
  });
});

describe("verdict and rating", () => {
  it("maps items to chip colours", () => {
    expect(verdictFor([])).toBe("green");
    expect(verdictFor([item({ severity: 3, category: "complexity" })])).toBe("green");
    expect(verdictFor([item({ severity: 2 })])).toBe("amber");
    expect(verdictFor([item({ severity: 1 })])).toBe("red");
    expect(verdictFor([], false)).toBe("red");
  });

  it("suggests FSRS ratings from correctness, score and speed", () => {
    expect(suggestedRating(false, 0.9)).toBe(1);
    expect(suggestedRating(true, 0.7)).toBe(2);
    expect(suggestedRating(true, 0.9, 20_000)).toBe(2);
    expect(suggestedRating(true, 1, 3_000)).toBe(4);
    expect(suggestedRating(true, 0.9)).toBe(3);
  });
});
