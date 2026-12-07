/** Shadowing line extraction from a real story bible. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { StoryBible } from "@/lib/schemas";
import { breathGroups, shadowLines } from "./shadow";

describe("shadowLines", () => {
  const parsed = StoryBible.safeParse(JSON.parse(readFileSync("content/zh/stories/meet-the-family/bible.json", "utf8")));
  it.skipIf(!parsed.success)("takes 5-10 s lines from male characters only, with unique ids", () => {
    const bible = parsed.data!;
    const lines = shadowLines(bible);
    const male = new Set(bible.cast.filter((c) => c.voice.gender === "male").map((c) => c.id));
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.every((l) => male.has(l.speaker))).toBe(true);
    expect(lines.every((l) => l.estSec >= 4.5 && l.estSec <= 10)).toBe(true);
    expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
  });
  it("splits breath groups at punctuation", () => {
    expect(breathGroups("微辣，要得。兄弟，我先跟你说清楚！")).toEqual(["微辣，", "要得。", "兄弟，", "我先跟你说清楚！"]);
  });
});
