// Validator: level checks, target structures, length, persona and content rules.
import { describe, expect, it } from "vitest";
import { validatePassage, type ValidationInput } from "./validate";

const patterns = new Map([
  ["jiranjiu", { id: "jiranjiu", pattern: "既然…就…" }],
  ["bijing", { id: "bijing", pattern: "毕竟" }],
]);
const known = new Set(["今天", "我们", "去", "吃", "饭", "吧", "既然", "来", "了", "就", "多", "吃", "点儿", "妈妈", "说", "你", "好", "毕竟", "是", "长辈", "行", "没问题", "没", "问题", "吃饭", "他", "很", "高兴", "喝", "茶"]);

function input(over: Partial<ValidationInput>): ValidationInput {
  return {
    lines: [
      { speaker: "mom", zh: "既然来了，就多吃点儿！", en: "Since you're here, eat more!" },
      { speaker: "you", zh: "行，没问题。", en: "OK, no problem." },
      { speaker: "narrator", zh: "妈妈很高兴。", en: "Mom is happy." },
    ],
    known, targetPatterns: ["jiranjiu"], patterns, maxChars: 60, castIds: ["mom", "dad"],
    ...over,
  };
}

describe("validatePassage", () => {
  it("passes a comprehensible passage with its target structure", () => {
    const v = validatePassage(input({}));
    expect(v.ok).toBe(true);
    expect(v.patternsFound).toEqual(["jiranjiu"]);
    expect(v.knownShare).toBeGreaterThanOrEqual(0.85);
  });

  it("fails when too many words are unknown (level check)", () => {
    const v = validatePassage(input({ lines: [{ speaker: "mom", zh: "既然阁下莅临寒舍，就请品鉴佳酿珍馐。", en: "Since you grace my humble abode, please savour the fine wine and delicacies." }] }));
    expect(v.ok).toBe(false);
    expect(v.issues.map((i) => i.code)).toContain("too_hard");
  });

  it("only warns when a passage is too easy", () => {
    const v = validatePassage(input({ lines: [{ speaker: "mom", zh: "既然来了，就吃饭吧。我们去吃饭，今天多吃点儿。", en: "Since you came, let's eat. Let's go eat; eat more today." }] }));
    expect(v.issues.find((i) => i.code === "too_easy")?.severity, JSON.stringify(v)).toBe("warning");
    expect(v.ok, JSON.stringify(v.issues)).toBe(true);
  });

  it("requires every known target structure; unknown ids are ignored", () => {
    const v = validatePassage(input({ targetPatterns: ["jiranjiu", "bijing", "not_a_pattern"] }));
    expect(v.issues.filter((i) => i.code === "missing_pattern")).toHaveLength(1);
    expect(v.ok).toBe(false);
  });

  it("enforces the length cap with a small slack, and a minimum", () => {
    expect(validatePassage(input({ maxChars: 10 })).issues.map((i) => i.code)).toContain("too_long");
    expect(validatePassage(input({ maxChars: 18 })).ok).toBe(true); // 20 chars ≤ 18 × 1.15
    expect(validatePassage(input({ lines: [{ speaker: "mom", zh: "好。", en: "OK." }], targetPatterns: [] })).issues.map((i) => i.code)).toContain("too_short");
  });

  it("rejects speakers outside the cast and cutesy lines for Ivan", () => {
    const v = validatePassage(input({ lines: [...input({}).lines, { speaker: "uncle_bob", zh: "你好", en: "Hi" }, { speaker: "you", zh: "人家好高兴啦~", en: "I'm so happy~" }] }));
    expect(v.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["unknown_speaker", "register"]));
  });

  it("rejects explicit content in Chinese or English, but allows a kiss", () => {
    expect(validatePassage(input({ lines: [...input({}).lines, { speaker: "narrator", zh: "他们做爱了。", en: "..." }] })).issues.map((i) => i.code)).toContain("explicit");
    expect(validatePassage(input({ lines: [...input({}).lines, { speaker: "narrator", zh: "她吻了你。", en: "They undress, naked." }] })).issues.map((i) => i.code)).toContain("explicit");
    expect(validatePassage(input({ lines: [...input({}).lines, { speaker: "narrator", zh: "她吻了你。", en: "She kisses you." }] })).issues.map((i) => i.code)).not.toContain("explicit");
  });

  it("requires an English line and Chinese text", () => {
    const v = validatePassage(input({ lines: [{ speaker: "mom", zh: "hello", en: "" }], targetPatterns: [] }));
    expect(v.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["not_chinese", "missing_en"]));
  });
});
