/** Leech words flagged for a story placement reach the story generator (≤ 3 words). */
import { beforeEach, describe, expect, it } from "vitest";
import { _useTestDb } from "@/lib/local/db";
import { createNotesFromItems } from "./factory";
import { flagForStory, storyLeechWords } from "./leech";

describe("storyLeechWords", () => {
  beforeEach(() => { _useTestDb(`leech-${Math.random()}`); });

  it("returns up to 3 flagged words with an example that contains them", async () => {
    const { created } = await createNotesFromItems([
      { kind: "word", zh: "犹豫", en: "to hesitate", sentences: [{ zh: "他犹豫了一下。", en: "He hesitated." }] },
      { kind: "word", zh: "尴尬", en: "awkward" },
      { kind: "word", zh: "机场", en: "airport" },
      { kind: "word", zh: "礼貌", en: "polite" },
      { kind: "word", zh: "邀请", en: "invite" },
      { kind: "sentence", zh: "我们下次再聊吧。", en: "Let's talk next time." },
    ], "pleco");
    for (const n of created.filter((x) => x.payload.zh !== "机场")) await flagForStory(n);
    const words = await storyLeechWords();
    expect(words).toHaveLength(3);
    expect(words.map((w) => w.zh)).not.toContain("机场"); // not flagged
    expect(words.map((w) => w.zh)).not.toContain("我们下次再聊吧。"); // sentences aren't words
    const all = await storyLeechWords(10);
    expect(all.find((w) => w.zh === "犹豫")).toEqual({ zh: "犹豫", en: "to hesitate", example: "他犹豫了一下。" });
  });
});
