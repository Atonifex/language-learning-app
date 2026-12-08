/**
 * Feedback Engine pipeline tests against the mock (tests/setup.ts forces mocks, so no
 * paid call can happen). Covers all four entry points, the eval fixtures (the mock
 * must not flag ANY must-not-flag sentence, and must meet the recall target), and the
 * rules on real engine output (cap, ranking, word cap, praise, register lens).
 */
import { describe, expect, it } from "vitest";
import { JudgeResult, ReportResponse, TurnResponse, WeeklyResponse } from "@/lib/feedback/client";
import { FIXTURES, TARGETS, isFlagged, score, type TurnLike } from "@/evals/feedback/score";
import { fastJudge, judge, report, turn, weekly } from "./engine";
import { isGenericPraise } from "./rules";
import { structuresUsed } from "./patterns";
import { JudgeRequest } from "@/lib/feedback/client";

describe("turn (mock)", () => {
  it("returns a schema-valid response flagged as mock", async () => {
    const res = await turn({ context: "scene", text: "我去了商店昨天。" });
    expect(TurnResponse.parse(res)).toBeTruthy();
    expect(res.mock).toBe(true);
    expect(res.verdict).toBe("amber");
    expect(res.items[0]!.corrected).toBe("我昨天去了商店。");
    expect(res.recast).toContain("昨天去了商店");
  });

  it("marks tone slips red and meaning-breaking first", async () => {
    const res = await turn({ context: "scene", text: "我想卖一杯咖啡，可是我的朋友跑的很快。" });
    expect(res.verdict).toBe("red");
    expect(res.items[0]!.severity).toBe(1);
    expect(res.items[0]!.category).toBe("tone");
  });

  it("never returns more than 3 items, each explanation ≤ 25 words", async () => {
    const res = await turn({ context: "scene", text: "都我们喜欢吃饭饭，我有二个哥哥，他跑的很快，我工作在北京，人家不想去嘛。" });
    expect(res.items.length).toBeLessThanOrEqual(3);
    for (const i of res.items) expect(i.explanation_en.split(/\s+/).length).toBeLessThanOrEqual(25);
    const sev = res.items.map((i) => i.severity);
    expect([...sev].sort()).toEqual(sev);
  });

  it("gives register notes for cutesy forms, never errors", async () => {
    const res = await turn({ context: "scene", text: "人家不想去嘛。" });
    expect(res.items).toHaveLength(1);
    expect(res.items[0]!.category).toBe("register");
    expect(res.items[0]!.severity).toBe(3);
    expect(res.verdict).toBe("amber");
    expect(res.register!.softness).toBeGreaterThan(0);
  });

  it("always gives specific praise", async () => {
    for (const text of ["你好。", "既然来了，就多住几天吧。", "我工作在北京。"]) {
      const res = await turn({ context: "scene", text });
      expect(isGenericPraise(res.praise), res.praise).toBe(false);
    }
  });
});

describe("eval fixtures on the mock pipeline", () => {
  it("has ≥ 60 fixtures: ≥ 30 seeded errors and ≥ 25 must-not-flag", () => {
    expect(FIXTURES.seeded.length).toBeGreaterThanOrEqual(30);
    expect(FIXTURES.mustNotFlag.length).toBeGreaterThanOrEqual(25);
    expect(FIXTURES.seeded.length + FIXTURES.mustNotFlag.length).toBeGreaterThanOrEqual(60);
  });

  it("flags none of the must-not-flag sentences", async () => {
    for (const c of FIXTURES.mustNotFlag) {
      const res = await turn({ context: "scene", text: c.text });
      expect(isFlagged(res), `${c.id} ${c.text}: ${res.items.map((i) => i.corrected).join(" / ")}`).toBe(false);
      expect(res.items.filter((i) => i.severity <= 2)).toEqual([]);
    }
  });

  it("meets the precision and recall targets", async () => {
    const results = new Map<string, TurnLike>();
    for (const f of [...FIXTURES.seeded, ...FIXTURES.mustNotFlag]) results.set(f.id, await turn({ context: "scene", text: f.text }));
    const r = score(FIXTURES, results);
    expect(r.precisionClean).toBeGreaterThanOrEqual(TARGETS.precision);
    expect(r.recall).toBeGreaterThanOrEqual(TARGETS.recall);
  });

  it("produces the fixture's error-log key wherever the mock catches the error", async () => {
    for (const s of FIXTURES.seeded) {
      const res = await turn({ context: "scene", text: s.text });
      const hit = res.items.find((i) => s.categories.includes(i.category));
      if (!hit || s.note.includes("mock not expected")) continue;
      const { errorSignature } = await import("@/lib/feedback/signature");
      expect(errorSignature(hit), s.id).toBe(s.key);
    }
  });
});

describe("judge", () => {
  it("fast path: normalised exact match needs no AI", () => {
    const r = fastJudge(JudgeRequest.parse({ context: "card", prompt: "Say hello", answer: "你好!", accepted: ["你好。"] }));
    expect(r?.correct).toBe(true);
    expect(r?.score).toBe(1);
    expect(r?.mock).toBe(false);
  });

  it("fast path ignores sentence-final particles", () => {
    const r = fastJudge(JudgeRequest.parse({ context: "card", prompt: "Let's go", answer: "我们走吧", accepted: ["我们走"] }));
    expect(r?.correct).toBe(true);
    expect(r?.score).toBe(0.95);
  });

  it("a one-character tone slip is NOT accepted by similarity", async () => {
    const r = await judge({ context: "card", prompt: "Order a coffee", answer: "我想卖一杯咖啡", accepted: ["我想买一杯咖啡"] });
    expect(JudgeResult.parse(r)).toBeTruthy();
    expect(r.correct).toBe(false);
    expect(r.suggestedRating).toBe(1);
    expect(r.feedback.verdict).toBe("red");
    expect(r.feedback.items[0]!.corrected).toContain("买");
  });

  it("accepts a close variant and suggests Easy for a fast perfect answer", async () => {
    const fast = await judge({ context: "card", prompt: "x", answer: "你好", accepted: ["你好"], responseMs: 2000 });
    expect(fast.suggestedRating).toBe(4);
    const close = await judge({ context: "card", prompt: "Order a coffee", answer: "我要一杯咖啡", accepted: ["我想要一杯咖啡"] });
    expect(close.correct).toBe(true);
    expect(close.feedback.verdict).toBe("green");
  });

  it("rejects an unrelated answer with a comprehension item", async () => {
    const r = await judge({ context: "card", prompt: "Order a coffee", answer: "我喜欢跑步", accepted: ["我想要一杯咖啡"] });
    expect(r.correct).toBe(false);
    expect(r.feedback.items[0]!.category).toBe("comprehension");
  });
});

describe("report (mock)", () => {
  it("builds ≤ 3 priorities with said/corrected/natural/why and a specific did-well", async () => {
    const res = await report({
      context: "scene",
      targetPatterns: ["jiranjiu"],
      turns: [
        { text: "我去了商店昨天。" },
        { text: "他跑的很快。" },
        { text: "他跑的很慢，我工作在北京。" },
        { text: "既然你来了，我们就去吃火锅吧。" },
        { text: "人家不想去嘛。" },
      ],
    });
    expect(ReportResponse.parse(res)).toBeTruthy();
    expect(res.priorities.length).toBeGreaterThan(0);
    expect(res.priorities.length).toBeLessThanOrEqual(3);
    for (const p of res.priorities) {
      expect(p.said).toBeTruthy();
      expect(p.corrected).toBeTruthy();
      expect(p.why.split(/\s+/).length).toBeLessThanOrEqual(25);
    }
    expect(res.structuresUsed).toContain("jiranjiu");
    expect(isGenericPraise(res.didWell)).toBe(false);
    expect(res.register).toBeDefined();
  });

  it("fills with a B2 upgrade using a target pattern when there are few errors", async () => {
    const res = await report({ context: "scene", targetPatterns: ["jiranjiu"], turns: [{ text: "我们明天去看电影吧。" }] });
    const up = res.priorities.find((p) => p.category === "complexity");
    expect(up?.advanced).toBeTruthy();
    expect(up?.pattern_id).toBe("jiranjiu");
  });
});

describe("weekly (mock)", () => {
  it("writes a Narrator report from aggregates", async () => {
    const res = await weekly({
      weekOf: "2026-11-30",
      partnerName: "小雨",
      minutesPracticed: 96,
      errorsFixed: [{ key: "grammar:的>得", errorType: "grammar", example: "他跑的很快", correction: "他跑得很快" }],
      errorsActive: [{ key: "pattern:shide", errorType: "grammar", example: "我坐高铁来了", correction: "我是坐高铁来的", count: 4 }],
      structuresUsed: ["jiranjiu"],
      accent: [{ week: "2026-11-23", score: 71 }, { week: "2026-11-30", score: 75 }],
    });
    expect(WeeklyResponse.parse(res)).toBeTruthy();
    expect(res.narratorIntro).toContain("说书人");
    expect(res.errorsFixed[0]).toContain("他跑得很快");
    expect(res.newStructuresUsed).toEqual(["既然…就…"]);
    expect(res.accentTrend).toContain("up 4");
    expect(res.nextFocus.length).toBeLessThanOrEqual(3);
    expect(res.partnerCheckPrompt).toContain("小雨");
  });
});

describe("structure detection", () => {
  it("detects target patterns without false 是…的 / 以为 / 被子 hits", () => {
    expect(structuresUsed("既然来了，就多住几天吧。")).toContain("jiranjiu");
    expect(structuresUsed("我是坐高铁来的。")).toContain("shide");
    expect(structuresUsed("我是他的朋友。")).not.toContain("shide");
    expect(structuresUsed("我以为你不来。")).not.toContain("yi_wei");
    expect(structuresUsed("我爱你一被子。")).not.toContain("beirangjiao");
  });
});
