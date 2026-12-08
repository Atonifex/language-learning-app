/**
 * Fake-word generator tests: determinism, validity (no trap is a real word, the
 * reverse of one or a piece of a longer one), shape, and that the committed bank
 * (fake-words.json) still passes the full CC-CEDICT + HSK 3.0 check and matches the
 * generator. Run with UPDATE_FAKE_WORDS=1 to regenerate the bank.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BANK_PER_LEVEL, BANK_SEED, FREE_CHARS, blockedPairs, generateFakeWords, isTwoHan, positionalPools, type FakeWordBank, type LevelWord } from "./fake-words";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BANK_PATH = path.join(ROOT, "lib/placement/fake-words.json");

const SMALL: LevelWord[] = [
  { zh: "学生", hsk: 1 }, { zh: "医生", hsk: 1 }, { zh: "朋友", hsk: 1 }, { zh: "电脑", hsk: 1 }, { zh: "上课", hsk: 1 },
  { zh: "手机", hsk: 1 }, { zh: "飞机", hsk: 1 }, { zh: "汽车", hsk: 1 }, { zh: "米饭", hsk: 1 }, { zh: "中国人", hsk: 1 },
  { zh: "经济", hsk: 4 }, { zh: "环境", hsk: 4 }, { zh: "管理", hsk: 4 }, { zh: "提高", hsk: 4 }, { zh: "效果", hsk: 4 },
  { zh: "责任", hsk: 4 }, { zh: "安排", hsk: 4 }, { zh: "规定", hsk: 4 }, { zh: "国际化", hsk: 4 },
];

describe("blockedPairs", () => {
  it("blocks real words, their reverses and pieces of longer words", () => {
    const b = blockedPairs(["牛奶", "国际化"]);
    expect(b.has("牛奶")).toBe(true);
    expect(b.has("奶牛")).toBe(true);
    expect(b.has("国际")).toBe(true);
    expect(b.has("际化")).toBe(true);
    expect(b.has("国化")).toBe(false);
  });
});

describe("generateFakeWords", () => {
  const blocked = blockedPairs(SMALL.map((w) => w.zh));
  const run = (seed: number) => generateFakeWords({ words: SMALL, isBlocked: (p) => blocked.has(p), perLevel: 3, seed });

  it("is deterministic for a seed and varies across seeds", () => {
    expect(run(7)).toEqual(run(7));
    expect(JSON.stringify(run(7))).not.toEqual(JSON.stringify(run(8)));
  });

  it("only produces two-character non-words built from same-level characters in real positions", () => {
    const bank = run(42);
    const pools = positionalPools(SMALL);
    for (const [lvl, fakes] of Object.entries(bank)) {
      expect(fakes.length).toBe(3);
      const pool = pools.get(Number(lvl))!;
      for (const f of fakes) {
        expect(isTwoHan(f)).toBe(true);
        expect(blocked.has(f)).toBe(false);
        expect(pool.first).toContain([...f][0]);
        expect(pool.second).toContain([...f][1]);
        // No free-standing function characters (她吃 is a phrase, not a trap).
        expect([...f].some((c) => FREE_CHARS.has(c))).toBe(false);
      }
      expect(new Set(fakes).size).toBe(fakes.length);
    }
  });

  it("never loops forever on a pool too small to fill", () => {
    const tiny = generateFakeWords({ words: [{ zh: "学生", hsk: 1 }], isBlocked: () => false, perLevel: 5, seed: 1 });
    expect(tiny["1"]!.length).toBeLessThan(5);
  });
});

describe("committed fake-word bank", () => {
  type HskRow = { zh: string; hsk: number };
  const hsk = JSON.parse(fs.readFileSync(path.join(ROOT, "data/lexicon/hsk30.json"), "utf8")) as HskRow[];
  const cedict = JSON.parse(fs.readFileSync(path.join(ROOT, "data/lexicon/cedict-lite.json"), "utf8")) as Record<string, unknown>;
  const blocked = blockedPairs([...Object.keys(cedict), ...hsk.map((w) => w.zh)]);
  const generated = generateFakeWords({ words: hsk, isBlocked: (p) => blocked.has(p), perLevel: BANK_PER_LEVEL, seed: BANK_SEED });

  if (process.env.UPDATE_FAKE_WORDS === "1") fs.writeFileSync(BANK_PATH, `${JSON.stringify(generated, null, 1)}\n`);
  const bank = JSON.parse(fs.readFileSync(BANK_PATH, "utf8")) as FakeWordBank;

  it("matches the generator output (regenerate with UPDATE_FAKE_WORDS=1)", () => {
    expect(bank).toEqual(generated);
  });

  it("has enough traps for every level and none is a real word", () => {
    for (const lvl of ["1", "2", "3", "4", "5", "6", "7"]) {
      const fakes = bank[lvl] ?? [];
      expect(fakes.length).toBe(BANK_PER_LEVEL);
      for (const f of fakes) {
        expect(isTwoHan(f)).toBe(true);
        expect(cedict[f]).toBeUndefined();
        expect(blocked.has(f)).toBe(false);
      }
    }
  });
});
