/**
 * Unit tests for the pure game logic: tone targets and sandhi notes, menu matching,
 * Chinese price parsing, the haggling vendor (both directions), direction keywords,
 * accent explanations and the speech-content checks.
 */
import { describe, expect, it } from "vitest";
import {
  accentWhy, connectorsUsed, containsLoose, directionAction, haggleScore, haggleStart, haggleStep, hanLength,
  matchDish, parseZhNumber, shown, splitDish, toneOfMarked, toneTargets, toneWhy,
} from "./logic";
import { personalizeConfig } from "./personalize";

describe("tones", () => {
  it("reads tone marks", () => {
    expect(toneOfMarked("nǎi")).toBe(3);
    expect(toneOfMarked("ma")).toBe(0);
    expect(toneOfMarked("jiù")).toBe(4);
  });
  it("honours authored readings", () => {
    const t = toneTargets("车", { 车: "jū" });
    expect(t[0]).toMatchObject({ pinyin: "jū", tone: 1 });
  });
  it("mentions 3-3 sandhi", () => {
    expect(toneWhy("你好", toneTargets("你好"))).toMatch(/rising/);
  });
});

describe("menu", () => {
  it("splits qualified dishes", () => {
    expect(splitDish("豆浆（不加糖）")).toEqual({ base: "豆浆", qual: "不加糖" });
  });
  it("needs the qualifier to match a qualified dish", () => {
    const dishes = ["豆浆", "豆浆（不加糖）", "油条"];
    expect(matchDish("来一杯豆浆，不加糖", dishes)).toBe(1);
    expect(matchDish("来一杯豆浆", dishes)).toBe(0);
    expect(matchDish("来碗面", dishes)).toBe(-1);
  });
});

describe("numbers", () => {
  it.each([
    ["二十块", 20], ["十五块钱", 15], ["三百五", 350], ["三百零五", 305], ["五块五", 5.5], ["给你25吧", 25], ["两千", 2000],
  ])("%s → %d", (t, n) => expect(parseZhNumber(t)).toBe(n));
  it("handles 亿 with a unit", () => {
    expect(parseZhNumber("四亿二", "亿元")).toBeCloseTo(4.2);
    expect(parseZhNumber("4.5亿", "亿元")).toBe(4.5);
  });
  it("returns null without a number", () => expect(parseZhNumber("太贵了")).toBeNull());
});

describe("haggle", () => {
  it("gives more ground to a polite reason than a bare lowball", () => {
    const s = haggleStart(30, 20);
    const rude = haggleStep(s, "十块");
    const nice = haggleStep(s, "老板，便宜点儿吧，我买给奶奶过生日，二十块行不行？");
    expect(nice.price).toBeLessThan(rude.price);
  });
  it("closes when Ivan accepts", () => {
    const s = haggleStep(haggleStart(30, 20), "好，成交");
    expect(s.done).toBe(true);
    expect(s.deal).toBe(30);
  });
  it("never goes below the floor and ends by round 5", () => {
    let s = haggleStart(30, 20);
    for (let k = 0; k < 6; k++) s = haggleStep(s, "五块");
    expect(s.done).toBe(true);
    expect(s.deal!).toBeGreaterThanOrEqual(s.floor);
  });
  it("works upwards when selling", () => {
    let s = haggleStart(800, 1200, "up");
    s = haggleStep(s, "老板，我们乐队常来演出，一千二行不行？");
    expect(shown(s, s.price)).toBeGreaterThan(800);
    expect(haggleScore(800, 1200, 1000, 1)).toBeGreaterThan(0.4);
    expect(haggleScore(800, 1200, 800, 0)).toBe(0);
  });
  it("scores price and politeness", () => {
    expect(haggleScore(30, 20, 20, 2)).toBe(1);
    expect(haggleScore(30, 20, 30, 0)).toBe(0);
  });
});

describe("directions", () => {
  it.each([
    ["从山门进去，一直往前走", "straight"], ["过了石桥，往左拐", "left"], ["前面路口右拐！", "right"],
    ["掉头！他往回跑了！", "back"], ["亭子就在右手边", "arrive"],
  ] as const)("%s → %s", (t, a) => expect(directionAction(t)).toBe(a));
});

describe("accent + speech checks", () => {
  it("explains n/l merger", () => {
    expect(accentWhy("牛奶", "liu lai")).toMatch(/n → l/);
  });
  it("finds connectors in order", () => {
    expect(connectorsUsed("一方面便宜，另一方面方便。毕竟时间宝贵。", ["一方面…另一方面…", "毕竟", "与其…不如…"])).toEqual(["一方面…另一方面…", "毕竟"]);
    expect(connectorsUsed("另一方面…一方面", ["一方面…另一方面…"])).toEqual([]);
  });
  it("loose contains ignores punctuation", () => {
    expect(containsLoose("福如东海、寿比南山！", "寿比南山")).toBe(true);
    expect(hanLength("你好，world！")).toBe(2);
  });
});

describe("personalizeConfig", () => {
  it("fills names deep inside configs", () => {
    const c = personalizeConfig({ prompt: "跟{partnerName}说", items: [{ zh: "{learnerName}来了" }], n: 3 }, { partnerName: "小雨", learnerName: "伊万" });
    expect(c).toEqual({ prompt: "跟小雨说", items: [{ zh: "伊万来了" }], n: 3 });
  });
});
