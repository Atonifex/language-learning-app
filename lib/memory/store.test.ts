// Character memory: Chinese-aware fact dedupe and interaction updates.
import { describe, expect, it } from "vitest";
import { _useTestDb } from "@/lib/local/db";
import { similarFacts, factTokens } from "./dedupe";
import { applyInteraction, emptyMemory, getMemory, mergeFacts, recordInteraction, memoryContext, MAX_FACTS } from "./store";

describe("Chinese fact dedupe", () => {
  it("treats near-identical Chinese facts as the same", () => {
    expect(similarFacts("Ivan 喜欢喝咖啡", "Ivan 很喜欢喝咖啡。")).toBe(true);
    expect(similarFacts("Ivan 是做软件的", "Ivan是做软件的")).toBe(true);
  });
  it("keeps different Chinese facts apart (the legacy bug merged every Hanzi fact)", () => {
    expect(similarFacts("Ivan 喜欢喝咖啡", "Ivan 会弹吉他")).toBe(false);
    expect(similarFacts("伊万明年去安徽", "伊万的妈妈是医生")).toBe(false);
  });
  it("never matches an empty fact", () => {
    expect(similarFacts("", "Ivan 会弹吉他")).toBe(false);
  });
  it("tokenises Han text into bigrams and Latin into words", () => {
    expect(factTokens("Ivan喜欢")).toEqual(new Set(["w:ivan", "b:喜欢"]));
  });
});

describe("memory merge", () => {
  it("refreshes a repeated fact instead of duplicating it, keeping the longer wording", () => {
    const merged = mergeFacts(
      [{ fact: "Ivan 喜欢喝咖啡", category: "preference", learnedAt: "2026-01-01" }, { fact: "Ivan 会弹吉他", category: "personal", learnedAt: "2026-01-02" }],
      [{ fact: "Ivan 特别喜欢喝咖啡", category: "preference", learnedAt: "2026-02-01" }],
    );
    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({ fact: "Ivan 特别喜欢喝咖啡", category: "preference", learnedAt: "2026-02-01" });
  });
  it("caps facts, keeping the most recent", () => {
    // Distinct Han strings: four consecutive code points per fact, no shared bigrams.
    const many = Array.from({ length: 20 }, (_, i) => ({ fact: String.fromCodePoint(...[0, 1, 2, 3].map((k) => 0x4e00 + i * 10 + k)), category: "other", learnedAt: `2026-01-${String(i + 1).padStart(2, "0")}` }));
    const merged = mergeFacts([], many);
    expect(merged).toHaveLength(MAX_FACTS);
    expect(merged[0]!.learnedAt).toBe("2026-01-20");
  });
  it("caps relationship moves at ±5 and counts interactions", () => {
    const m = applyInteraction(emptyMemory("s", "dad", 30), { relationshipDelta: 40, mood: "warm", at: "t" });
    expect(m.relationship).toEqual({ level: 35, mood: "warm", interactions: 1 });
    expect(applyInteraction(m, { relationshipDelta: -40 }).relationship.level).toBe(30);
  });
  it("persists to IndexedDB and produces a bounded context", async () => {
    _useTestDb("memory-test");
    await recordInteraction("meet-the-family", "grandma", { facts: [{ fact: "Ivan 会弹吉他", category: "personal" }] });
    const m = await getMemory("meet-the-family", "grandma");
    expect(m.facts.map((f) => f.fact)).toEqual(["Ivan 会弹吉他"]);
    expect(memoryContext(m)).toEqual({ facts: ["Ivan 会弹吉他"], relationship: 51, mood: "friendly" });
  });
});
