import { describe, expect, it } from "vitest";
import { knownRatio, normalizeZh, numberedToMarks, segment, surfaceTones, syllables, toPinyin, words, segmentWithPinyin } from "./text";

describe("segmentation", () => {
  it("splits words and marks punctuation as non-words", () => {
    const segs = segment("我们明天去上海，你觉得呢？");
    expect(segs.filter((s) => s.isWord).map((s) => s.text)).toContain("上海");
    expect(segs.find((s) => s.text === "，")?.isWord).toBe(false);
  });
  it("words() ignores latin and punctuation", () => {
    expect(words("OK，我们走吧！")).toEqual(expect.arrayContaining(["我们"]));
    expect(words("OK，我们走吧！")).not.toContain("OK");
  });
});

describe("pinyin", () => {
  it("adds tone marks with 一/不 sandhi", () => {
    expect(toPinyin("不是")).toBe("bú shì");
    expect(toPinyin("你好")).toBe("nǐ hǎo");
  });
  it("gives tone numbers per syllable with 0 for neutral", () => {
    expect(syllables("你好吗").map((s) => s.tone)).toEqual([3, 3, 0]);
  });
  it("converts numbered pinyin from Pleco", () => {
    expect(numberedToMarks("jing1ren2")).toBe("jīngrén");
    expect(numberedToMarks("nu:3")).toBe("nǚ");
    expect(numberedToMarks("lv4")).toBe("lǜ");
    expect(numberedToMarks("hao3 de5")).toBe("hǎo de");
    expect(numberedToMarks("gou3")).toBe("gǒu");
  });
});

describe("surface tones", () => {
  it("applies 3-3 sandhi and half third tone", () => {
    expect(surfaceTones(syllables("你好"))).toEqual(["2", "3"]);
    expect(surfaceTones(syllables("你们"))).toEqual(["half3", "0"]);
    expect(surfaceTones(syllables("好吃"))).toEqual(["half3", "1"]);
  });
});

describe("known ratio", () => {
  it("counts known words and half-credits compounds of known characters", () => {
    const known = new Set(["我", "喜欢", "火", "车", "站"]);
    expect(knownRatio("我喜欢", known)).toBe(1);
    const r = knownRatio("我喜欢火车站", known);
    expect(r).toBeGreaterThan(0.6);
    expect(r).toBeLessThan(1);
  });
  it("normalizes punctuation and width", () => {
    expect(normalizeZh("你好，  世界！")).toBe("你好世界");
  });
});

describe("segmentWithPinyin", () => {
  it("reads particles in context", () => {
    const segs = segmentWithPinyin("结论来了。");
    expect(segs.find((x) => x.text === "了")?.pinyin).toBe("le");
    expect(segmentWithPinyin("我了解他").map((x) => x.pinyin).join(" ")).toContain("liǎo jiě");
  });
  it("keeps segments aligned around punctuation and Latin text", () => {
    const segs = segmentWithPinyin("OK，好了！");
    expect(segs.map((x) => x.text).join("")).toBe("OK，好了！");
    expect(segs.filter((x) => x.isWord).map((x) => x.pinyin).join(" ")).toBe("hǎo le");
  });
});

describe("readings (learner fixes)", () => {
  it("reads 得 by context", () => {
    expect(toPinyin("他跑得很快。")).toBe("tā pǎo de hěn kuài。");
    expect(toPinyin("我得走了。")).toBe("wǒ děi zǒu le。");
    expect(toPinyin("这个得到了")).toContain("dé dào");
  });
  it("makes word-final 子 neutral except in real 子 words", () => {
    expect(toPinyin("饺子")).toBe("jiǎo zi");
    expect(syllables("孩子").map((x) => x.tone)).toEqual([2, 0]);
    expect(toPinyin("孔子")).toBe("kǒng zǐ");
  });
});
