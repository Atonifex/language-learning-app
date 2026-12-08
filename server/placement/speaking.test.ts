/**
 * Speaking-sample rater tests (mock path, which tests/setup.ts forces): schema-valid
 * output, skills that move in the right direction with richer speech, the register
 * lens, item caps, and determinism.
 */
import { describe, expect, it } from "vitest";
import { measure, mockSpeaking, rateSpeaking } from "./speaking";
import { SpeakingResponse } from "@/lib/placement/speaking";

const SIMPLE = "我周末去了超市。我买了水果。我很累。我回家了。我看电视。";
const RICH = "虽然周六下雨了，但是我们还是去了朋友家。因为他刚搬家，所以我们帮他整理房间，后来一起吃了火锅。其实挺累的，不过很有意思，毕竟好久没见了。";
const CUTESY = "人家周末好累啦~ 吃了饭饭就睡觉觉了，嗯嗯。";

describe("measure", () => {
  it("counts sentences, linking words and pace", () => {
    const m = measure(RICH, 30);
    expect(m.connectors).toEqual(expect.arrayContaining(["虽然", "但是", "因为", "所以"]));
    expect(m.sentences).toBe(3);
    expect(m.cpm).toBeGreaterThan(100);
    expect(measure(SIMPLE).cpm).toBeNull();
  });
});

describe("mockSpeaking", () => {
  it("rates richer, linked speech higher on grammar range and fluency", () => {
    const simple = mockSpeaking({ prompt: "说说你的周末", transcript: SIMPLE, via: "text" });
    const rich = mockSpeaking({ prompt: "说说你的周末", transcript: RICH, via: "text" });
    expect(rich.skills.grammarRange).toBeGreaterThan(simple.skills.grammarRange);
    expect(rich.skills.fluency).toBeGreaterThan(simple.skills.fluency);
    expect(rich.skills.vocabulary).toBeGreaterThanOrEqual(simple.skills.vocabulary);
  });

  it("suggests linking words when there are none", () => {
    const r = mockSpeaking({ prompt: "说说你的周末", transcript: SIMPLE, via: "text" });
    expect(r.items.some((i) => i.category === "complexity")).toBe(true);
    expect(r.summary).toMatch(/no linking words/);
  });

  it("lowers register for cutesy speech and notes it", () => {
    const cute = mockSpeaking({ prompt: "说说你的周末", transcript: CUTESY, via: "text" });
    const plain = mockSpeaking({ prompt: "说说你的周末", transcript: RICH, via: "text" });
    expect(cute.skills.register).toBeLessThan(plain.skills.register);
    expect(cute.items.some((i) => i.category === "register")).toBe(true);
  });

  it("caps items at 3 with ≤ 25-word explanations and specific praise", () => {
    const r = mockSpeaking({ prompt: "x", transcript: `${SIMPLE}${CUTESY}我昨天去了商店昨天。他跑的很快。`, via: "text" });
    expect(r.items.length).toBeLessThanOrEqual(3);
    for (const it of r.items) expect(it.explanation_en.split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(r.didWell).not.toMatch(/good job/i);
  });

  it("is deterministic", () => {
    expect(mockSpeaking({ prompt: "p", transcript: RICH, via: "voice", durationSec: 40 })).toEqual(mockSpeaking({ prompt: "p", transcript: RICH, via: "voice", durationSec: 40 }));
  });
});

describe("rateSpeaking", () => {
  it("returns a schema-valid response flagged as mock without keys", async () => {
    const r = await rateSpeaking({ prompt: "说说你的周末", transcript: RICH, via: "voice", durationSec: 45 });
    expect(SpeakingResponse.parse(r).mock).toBe(true);
    expect(r.items.length).toBeLessThanOrEqual(3);
  });
});
