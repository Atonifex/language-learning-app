/** Pleco parser tests: XML, both text formats, BOM/CRLF, malformed lines, duplicates. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { firstSense, hskFromCategory, normalizePinyin, parsePleco } from "./parse";

const fx = (f: string) => fs.readFileSync(path.resolve(import.meta.dirname, "../../tests/fixtures/pleco", f), "utf8");

describe("parsePleco XML", () => {
  const { cards, stats } = parsePleco(fx("sample.xml"));
  const by = new Map(cards.map((c) => [c.simplified, c]));

  it("detects the format and counts", () => {
    expect(stats.format).toBe("xml");
    expect(stats.totalEntries).toBe(6);
    expect(stats.cards).toBe(5);
    expect(stats.duplicates).toBe(1);
    expect(stats.malformed).toBe(1); // "abc" headword
  });

  it("reads headwords, tone-marked pinyin and the first sense", () => {
    const m = by.get("妈妈")!;
    expect(m.traditional).toBe("媽媽");
    expect(m.pinyin).toBe("māma");
    expect(m.defnShort).toBe("mom; mother");
    expect(by.get("女儿")!.pinyin).toBe("nǚ'ér");
    expect(by.get("机场")!.defnShort).toBe("airport"); // inline example dropped
    expect(by.get("谈判")!.defnShort).toBe("negotiate"); // cut at sense 2
  });

  it("keeps single-character headwords as strings", () => {
    expect(by.get("一")!.pinyin).toBe("yī");
    expect(by.get("一")!.traditional).toBeUndefined(); // same as simplified
  });

  it("derives HSK level from HSK 3.0 categories (7-9 → 7)", () => {
    expect(by.get("妈妈")!.hskLevel).toBe(1);
    expect(by.get("谈判")!.hskLevel).toBe(7);
    expect(by.get("女儿")!.hskLevel).toBeUndefined();
  });

  it("merges duplicate categories", () => {
    expect(by.get("机场")!.categories.sort()).toEqual(["HSK 3.0/Level 4", "HSK 3.0/Mastered", "Travel Words"]);
    expect(stats.categories["Travel Words"]).toBe(2);
  });

  it("reads review history", () => {
    const h = by.get("妈妈")!.history!;
    expect(h).toMatchObject({ reviewed: 3, correct: 3, incorrect: 0 });
    expect(h.lastReviewed).toBe(new Date(1700000000 * 1000).toISOString());
    expect(stats.withHistory).toBe(2);
    expect(by.get("机场")!.history).toBeUndefined();
  });

  it("accepts raw bytes with a BOM", () => {
    const bytes = new TextEncoder().encode("﻿" + fx("sample.xml"));
    expect(parsePleco(bytes).stats.cards).toBe(5);
  });
});

describe("parsePleco text with // categories", () => {
  it("parses cards, categories, duplicates and malformed lines", () => {
    const { cards, stats } = parsePleco(fx("sample.txt"));
    const by = new Map(cards.map((c) => [c.simplified, c]));
    expect(stats.format).toBe("text");
    expect(stats.cards).toBe(4);
    expect(stats.duplicates).toBe(1);
    expect(stats.malformed).toBe(2);
    expect(by.get("妈妈")).toMatchObject({ pinyin: "māma", hskLevel: 1, categories: ["HSK 3.0/Level 1"] });
    expect(by.get("女儿")).toMatchObject({ pinyin: "nǚ'ér", categories: ["Family"] });
    expect(by.get("机场")!.categories.sort()).toEqual(["Family", "HSK 3.0/Level 4"]);
    expect(by.get("机场")!.hskLevel).toBe(4);
  });

  it("handles BOM + CRLF and gives the same result", () => {
    const crlf = "﻿" + fx("sample.txt").replace(/\n/g, "\r\n");
    const a = parsePleco(fx("sample.txt"));
    const b = parsePleco(crlf);
    expect(b.cards).toEqual(a.cards);
    expect(b.stats.malformed).toBe(a.stats.malformed);
  });
});

describe("parsePleco delimited text", () => {
  it("splits simplified[traditional] and the 4-column variant", () => {
    const { cards, stats } = parsePleco(fx("sample-delimited.txt"));
    const by = new Map(cards.map((c) => [c.simplified, c]));
    expect(stats.cards).toBe(4);
    expect(stats.malformed).toBe(1);
    expect(by.get("机场")).toMatchObject({ traditional: "機場", pinyin: "jīchǎng", defnShort: "airport" });
    expect(by.get("爱")).toMatchObject({ pinyin: "ài", defnShort: "to love" });
    expect(by.get("爱")!.traditional).toBeUndefined();
  });
});

describe("helpers", () => {
  it("hskFromCategory", () => {
    expect(hskFromCategory("HSK 3.0/Level 6")).toBe(6);
    expect(hskFromCategory("HSK 3.0/Level 7-9")).toBe(7);
    expect(hskFromCategory("HSK 2012-2018/Level 5")).toBeUndefined();
    expect(hskFromCategory("Travel")).toBeUndefined();
  });
  it("normalizePinyin", () => {
    expect(normalizePinyin("xi1an1")).toBe("xī'ān");
    expect(normalizePinyin("ni3 hao3")).toBe("nǐhǎo");
    expect(normalizePinyin("nǐ hǎo")).toBe("nǐ hǎo");
  });
  it("firstSense caps at 80 chars on a boundary", () => {
    const long = Array.from({ length: 20 }, (_, i) => `meaning number ${i}`).join("; ");
    const s = firstSense(`verb ${long}`);
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.startsWith("meaning number 0")).toBe(true);
    expect(s.endsWith(";")).toBe(false);
  });
  it("parses a large synthetic XML quickly", () => {
    const card = (i: number) => `<card language="chinese"><entry><headword charset="sc">词${String.fromCharCode(0x4e00 + (i % 20000))}${i}</headword><headword charset="tc">詞</headword><pron type="hypy" tones="numbers">ci2</pron><defn>noun a fairly long synthetic definition used only to size the test file; more words here 例子 example sentence goes here</defn></entry><catassign category="HSK 3.0/Level 4"/><scoreinfo correct="1" incorrect="0" reviewed="1" lastreviewedtime="1568045015"/></card>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><plecoflash formatversion="2"><cards>${Array.from({ length: 12000 }, (_, i) => card(i)).join("")}</cards></plecoflash>`;
    const t0 = performance.now();
    const { stats } = parsePleco(xml);
    expect(stats.cards).toBe(12000);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
