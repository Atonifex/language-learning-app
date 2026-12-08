/** Story-finish rewards: the phrase pack becomes real cards, and rewards are granted once. */
import { beforeEach, describe, expect, it } from "vitest";
import type { Beat } from "@/lib/schemas";
import { _useTestDb, db } from "@/lib/local/db";
import type { PlayableChapter } from "./types";
import { getRewards, grantStoryRewards, phrasePackItems } from "./run-store";

const chapter = (number: number, beats: Beat[]): PlayableChapter => ({ id: `c${number}`, number, title: { zh: "章", en: "ch" }, summary: "", hook: "", cliffhanger: "", estMinutes: 5, targets: { patterns: [], vocab: [], canDo: [], culture: [] }, beats, act: 1, actTitle: "" });

const story = {
  slug: "meet",
  cast: [],
  rewards: { phrasePack: "家宴必备 · Family Banquet phrase pack", postcard: "全家福" },
  chapters: [
    chapter(1, [
      { id: "d", type: "dialogue", lines: [
        { speaker: "dad", zh: "{partnerName}说你很能干。", en: "{partnerName} says you're capable.", keyLine: true },
        { speaker: "dad", zh: "坐吧。", en: "Sit." },
      ] },
      { id: "s", type: "speak", prompt: { zh: "敬酒", en: "Toast Grandma" }, modelAnswers: ["祝奶奶身体健康！"], character: "nainai" },
    ] as Beat[]),
    chapter(2, [{ id: "d2", type: "dialogue", lines: [{ speaker: "you", zh: "祝奶奶身体健康！", en: "dup", keyLine: true }] }] as Beat[]),
  ],
};

describe("phrasePackItems", () => {
  it("takes key lines and speak model answers, fills names, dedupes", () => {
    const items = phrasePackItems(story, { partnerName: "小雨" });
    expect(items.map((i) => i.zh)).toEqual(["小雨说你很能干。", "祝奶奶身体健康！"]);
    expect(items[0]).toMatchObject({ kind: "sentence", en: "小雨 says you're capable.", sourceRef: "story:meet/ch1", tags: ["phrase-pack", "meet"] });
  });
});

describe("grantStoryRewards", () => {
  beforeEach(() => { _useTestDb(`run-store-${Math.random()}`); });

  it("creates phrase-pack notes once and records plain-text rewards", async () => {
    const r = await grantStoryRewards(story, { partnerName: "小雨" });
    expect(r.phrasePacks).toHaveLength(1);
    expect(r.phrasePacks[0]).toMatchObject({ slug: "meet", text: story.rewards.phrasePack, cards: 2 });
    expect(r.postcards[0]?.text).toBe("全家福");
    expect(await db().notes.count()).toBe(2);
    await grantStoryRewards(story, { partnerName: "小雨" });
    expect((await getRewards()).phrasePacks).toHaveLength(1);
    expect(await db().notes.count()).toBe(2);
  });
});
