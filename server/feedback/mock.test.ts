/** Mock judge: pattern cards accept any clean use of the target structure. */
import { describe, expect, it } from "vitest";
import { JudgeRequest } from "@/lib/feedback/client";
import { mockJudge } from "./mock";

const base = { context: "card" as const, prompt: "Since it's raining, let's stay in.", lang: "zh" as const };

describe("mockJudge with a target pattern", () => {
  it("accepts a different sentence that uses the target structure cleanly", () => {
    const req = JudgeRequest.parse({ ...base, answer: "既然下雨了，我们就在家看电影吧。", accepted: ["既然下雨了，就别出去了。"], targetPattern: "jiranjiu" });
    const r = mockJudge(req);
    expect(r.correct).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(0.8);
    expect(r.items.every((i) => i.severity === 3)).toBe(true);
  });

  it("still rejects an answer that ignores the structure and the prompt", () => {
    const req = JudgeRequest.parse({ ...base, answer: "我喜欢吃苹果。", accepted: ["既然下雨了，就别出去了。"], targetPattern: "jiranjiu" });
    expect(mockJudge(req).correct).toBe(false);
  });
});
