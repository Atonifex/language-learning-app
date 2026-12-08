/** Local answer checking and multiple-choice options. */
import { describe, expect, it } from "vitest";
import { buildOptions, localJudge, shortGloss, toneNumbers, usesPattern } from "./answers";
import { localFallback } from "./judge";

describe("localJudge", () => {
  it("accepts punctuation/width differences and pinyin", () => {
    expect(localJudge("你好！", ["你好"]).correct).toBe(true);
    expect(localJudge("ｎｉ hao", ["你好"]).how).toBe("pinyin");
    expect(localJudge("nǐ hǎo", ["你好"]).correct).toBe(true);
    expect(localJudge("我很好", ["你好"]).correct).toBe(false);
    expect(localJudge("", ["你好"]).correct).toBe(false);
  });
  it("detects patterns in order", () => {
    expect(usesPattern("既然你来了，就一起吃吧", "既然…就…")).toBe(true);
    expect(usesPattern("就既然", "既然…就…")).toBe(false);
  });
  it("fallback explains why", () => {
    expect(localFallback("既然下雨了，我们就别去了", ["既然下雨了，就在家吧"], "既然…就…").correct).toBe(true);
    expect(localFallback("下雨了", ["既然下雨了，就在家吧"], "既然…就…").why).toMatch(/needs the structure/);
  });
});

describe("options", () => {
  const pool = [
    { zh: "机场", en: "airport" }, { zh: "女儿", en: "daughter" }, { zh: "谈判", en: "negotiate" },
    { zh: "妈妈", en: "mother" }, { zh: "母亲", en: "mother" }, { zh: "桌子", en: "table" },
  ];
  it("builds 4 unique options including the answer, deterministic per seed", () => {
    const ans = { zh: "妈妈", en: "mother" };
    const opts = buildOptions(ans, pool, 4, "en", 42);
    expect(opts).toHaveLength(4);
    expect(opts.filter((o) => o.en === "mother")).toHaveLength(1);
    expect(buildOptions(ans, pool, 4, "en", 42)).toEqual(opts);
  });
  it("short gloss and tones", () => {
    expect(shortGloss("to like; to be fond of")).toBe("to like");
    expect(toneNumbers("妈妈")).toEqual([1, 5]);
    expect(toneNumbers("机场")).toEqual([1, 3]);
  });
});
