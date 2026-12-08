/** "What got better today" computation and the partner-sentence pick. */
import { describe, expect, it } from "vitest";
import { computeBetter, highlightOf, pickPartnerSentence, type BetterInput } from "./summary";

const START = "2026-12-07T08:00:00.000Z";
const END = "2026-12-07T08:16:00.000Z";
const at = (min: number) => new Date(Date.parse(START) + min * 60_000).toISOString();

function input(over: Partial<BetterInput> = {}): BetterInput {
  return {
    startedAt: START, endedAt: END,
    events: [
      { key: "sig:de", from: "active", to: "improving", at: at(3) },
      { key: "sig:de", from: "improving", to: "fixed", at: at(5) },
      { key: "sound:n_ng", from: "active", to: "improving", at: at(10) },
      { key: "old", from: "active", to: "fixed", at: at(-60) }, // before the session
      { key: "relapsed", from: "active", to: "improving", at: at(4) },
      { key: "sig:le", from: "new", to: "active", at: at(6) }, // a new error, not an improvement
    ],
    errorLog: [
      { key: "sig:de", example: "跑的很快", correction: "跑得很快", status: "fixed" },
      { key: "sound:n_ng", example: "很冷 (lěng)", status: "improving" },
      { key: "old", example: "x", status: "fixed" },
      { key: "relapsed", example: "y", status: "active" },
    ],
    reviewLogs: [
      { cardId: "a", rating: 3, reviewedAt: at(1) },
      { cardId: "b", rating: 1, reviewedAt: at(1.5) },
      { cardId: "b", rating: 3, reviewedAt: at(2.5) }, // relearned later: first try still counts as a miss
      { cardId: "c", rating: 4, reviewedAt: at(2) },
      { cardId: "z", rating: 3, reviewedAt: at(-5) }, // before the session
    ],
    structuresToday: [["jiranjiu", "biijing"], ["jiranjiu"]],
    structuresBefore: ["biijing"],
    ...over,
  };
}

describe("computeBetter", () => {
  it("lists error-log entries that moved to improving or fixed during the session, best move first", () => {
    const b = computeBetter(input());
    expect(b.improved.map((x) => [x.key, x.to])).toEqual([["sig:de", "fixed"], ["sound:n_ng", "improving"]]);
    expect(b.improved[0]!.correction).toBe("跑得很快");
  });

  it("drops entries that relapsed to active before the end", () => {
    expect(computeBetter(input()).improved.some((x) => x.key === "relapsed")).toBe(false);
  });

  it("counts unique cards with first-try accuracy inside the window", () => {
    const b = computeBetter(input());
    expect(b.cards).toEqual({ reviewed: 3, firstTryCorrect: 2, accuracy: 2 / 3, missed: 1 });
  });

  it("new structures are the ones never used before", () => {
    expect(computeBetter(input()).newStructures).toEqual(["jiranjiu"]);
  });

  it("empty session: nothing invented", () => {
    const b = computeBetter(input({ events: [], reviewLogs: [], structuresToday: [] }));
    expect(b).toEqual({ improved: [], cards: { reviewed: 0, firstTryCorrect: 0, accuracy: 0, missed: 0 }, newStructures: [], drill: undefined });
    expect(highlightOf(b)).toEqual({ highlight: undefined, struggled: undefined });
  });

  it("highlight prefers a new structure, then a fix, then card stats", () => {
    const b = computeBetter(input());
    expect(highlightOf(b, (id) => (id === "jiranjiu" ? "既然…就…" : id)).highlight).toBe("used 既然…就… for the first time");
    expect(highlightOf({ ...b, newStructures: [] }).highlight).toBe("跑得很快 is now fixed");
    expect(highlightOf({ ...b, newStructures: [], improved: [] }).highlight).toBe("3 cards at 67% first try");
    expect(highlightOf(b).struggled).toBe("1 card slipped");
  });
});

describe("pickPartnerSentence", () => {
  const report = { priorities: [{ said: "我觉得很好吃", corrected: "我觉得很好吃", natural: "这个真的挺好吃的", why: "挺…的 sounds relaxed", category: "naturalness" as const }] };
  it("prefers his own upgraded sentence", () => {
    expect(pickPartnerSentence(report, [{ zh: "叔叔好", source: "speak" }])).toMatchObject({ zh: "这个真的挺好吃的", source: "upgrade" });
  });
  it("skips an 'upgrade' identical to what he said, preferring the B2 version", () => {
    const same = { priorities: [{ said: "叔叔好，很高兴认识你们", corrected: "叔叔好，很高兴认识你们", natural: "叔叔好，很高兴认识你们。", advanced: "叔叔好，早就听小雨说起您了", why: "fine", category: "complexity" as const }] };
    // A different sentence on the same theme: a model line, not "your own sentence".
    expect(pickPartnerSentence(same, [])).toMatchObject({ zh: "叔叔好，早就听小雨说起您了", source: "model" });
    const close = { priorities: [{ said: "我是坐火车来的", corrected: "我是坐火车来的", natural: "我是坐火车来的", advanced: "我是坐高铁来的，挺快的", why: "x", category: "complexity" as const }] };
    expect(pickPartnerSentence(close, [])).toMatchObject({ source: "upgrade" });
    const noUp = { priorities: [{ ...same.priorities[0]!, advanced: undefined }] };
    expect(pickPartnerSentence(noUp, [{ zh: "我来帮您吧", source: "speak" }])?.zh).toBe("我来帮您吧");
  });
  it("labels an unrelated B2 sample as a model line, after today's story lines", () => {
    const sample = { priorities: [{ said: "好的", corrected: "好的", natural: "好的", advanced: "既然合同已经签了，我们就按计划来吧。", why: "try 既然…就…", category: "complexity" as const }] };
    expect(pickPartnerSentence(sample, [])).toMatchObject({ source: "model" });
    expect(pickPartnerSentence(sample, [{ zh: "阿姨您辛苦了", source: "story" }])).toMatchObject({ zh: "阿姨您辛苦了", source: "story" });
  });
  it("skips sentences used on recent end screens while there is an alternative", () => {
    const lines = [{ zh: "我来帮您吧", source: "speak" as const }, { zh: "阿姨您辛苦了", source: "story" as const }];
    expect(pickPartnerSentence(report, lines, ["这个真的挺好吃的。"])?.zh).toBe("我来帮您吧");
    expect(pickPartnerSentence(report, lines, ["这个真的挺好吃的", "我来帮您吧"])?.zh).toBe("阿姨您辛苦了");
    expect(pickPartnerSentence(report, [], ["这个真的挺好吃的"])?.zh).toBe("这个真的挺好吃的");
  });
  it("then a line he said in the story, then any story line", () => {
    expect(pickPartnerSentence(null, [{ zh: "阿姨您辛苦了", source: "story" }, { zh: "我来帮您吧", source: "speak" }])?.zh).toBe("我来帮您吧");
    expect(pickPartnerSentence({ priorities: [] }, [{ zh: "阿姨您辛苦了", source: "story" }])?.zh).toBe("阿姨您辛苦了");
    expect(pickPartnerSentence(null, [])).toBeNull();
  });
});
