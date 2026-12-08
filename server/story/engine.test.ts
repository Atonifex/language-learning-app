// Story engine end to end in mock mode: content loading, generation + validation,
// narrator, scenes, judging, memory extraction, remix, life hooks and signing.
import { describe, expect, it } from "vitest";
import { getPatterns, getPlayable, listSummaries, loadBible, getSideQuests, resolveStory } from "./content";
import { generateBeat, generateChapter, mockPassage, writerBrief } from "./generate";
import { validatePassage } from "./validate";
import { hasPattern } from "@/lib/story/patterns";
import { mockNarratorLine, narratorLine } from "./narrator";
import { buildInstructions, detectIntent, mockSceneTurn, resolveScene, sceneTurn } from "./scene";
import { judgeScene, mockJudge } from "./judge";
import { mockExtract } from "./memory-extract";
import { generateRemix } from "./remix";
import { generateLifeHookChapter, lifeHookStory } from "./lifehook";
import { signStory, verifyStory } from "./sign";
import { listCompanions } from "./companions";
import { arcadePools } from "./arcade";

describe("content", () => {
  it("loads and validates the complete bibles and lists zh + es libraries", async () => {
    const b = await loadBible("meet-the-family");
    expect(b.meta.status).toBe("complete");
    const zh = await listSummaries("zh");
    expect(zh.length).toBeGreaterThanOrEqual(7);
    expect(zh[0]!.status).toBe("complete");
    const es = await listSummaries("es");
    expect(es.map((s) => s.slug).sort()).toEqual(["backpacking-b1", "cafe-b1", "cia-b2"]);
    expect((await getSideQuests()).length).toBe(10);
  });
  it("rejects unknown slugs and unsigned client content", async () => {
    await expect(getPlayable("../etc")).rejects.toThrow();
    const s = await getPlayable("meet-the-family");
    await expect(resolveStory("meet-the-family", { ...s })).rejects.toThrow(/unsigned/);
  });
});

describe("generation", () => {
  it("generates a validated passage for an authored generated beat (mock)", async () => {
    const story = await getPlayable("meet-the-family");
    const ch = story.chapters.find((c) => c.beats.some((b) => b.type === "generated"))!;
    const beat = ch.beats.find((b) => b.type === "generated")!;
    const out = await generateBeat({ story, chapterId: ch.id, beatId: beat.id, partnerName: "小雨" });
    expect(out.mock).toBe(true);
    expect(out.fallback).toBe(false);
    expect(out.lines.length).toBeGreaterThan(1);
    expect(out.note).toContain("Mom");
    expect(out.lines.map((l) => l.zh).join("")).not.toContain("{partnerName}");
  });
  it("works leech words into the brief, the validator targets and the passage", async () => {
    const story = await getPlayable("meet-the-family");
    const ch = story.chapters.find((c) => c.beats.some((b) => b.type === "generated"))!;
    const index = ch.beats.findIndex((b) => b.type === "generated");
    const beat = ch.beats[index] as Extract<(typeof ch.beats)[number], { type: "generated" }>;
    const leech = [{ zh: "犹豫", en: "to hesitate" }, { zh: "尴尬", en: "awkward", example: "气氛有点儿尴尬。" }];
    const brief = writerBrief({ chapter: ch, index, beat, names: { partnerName: "小雨" }, knownCount: 3000, patternText: "", leechWords: leech });
    expect(brief).toContain("WORK THESE WORDS IN NATURALLY");
    expect(brief).toContain("犹豫 (to hesitate)、尴尬 (awkward)");
    expect(writerBrief({ chapter: ch, index, beat, names: {}, knownCount: 3000, patternText: "" })).not.toContain("WORK THESE WORDS");

    const out = await generateBeat({ story, chapterId: ch.id, beatId: beat.id, partnerName: "小雨", leechWords: leech });
    const text = out.lines.map((l) => l.zh).join("");
    expect(text).toContain("犹豫");
    expect(text).toContain("气氛有点儿尴尬。");
    expect(out.fallback).toBe(false);
  });
  it("the validator rejects a passage missing a target word", async () => {
    const v = validatePassage({ lines: [{ speaker: "narrator", zh: "大家都安静了一会儿，你深吸一口气，告诉自己慢慢来。", en: "x" }], known: new Set(), targetPatterns: [], targetWords: ["犹豫"], patterns: new Map(), maxChars: 200, castIds: [] });
    expect(v.issues.map((i) => i.code)).toContain("missing_word");
  });
  it("the mock writer picks the most readable example that contains the structure", async () => {
    const story = await getPlayable("chengdu-after-dark");
    const ch = story.chapters[1]!;
    const beat = { id: "g", type: "generated" as const, brief: "b", characters: [], targetPatterns: ["napaye"], maxChars: 220 };
    const known = new Set([..."哪怕再忙每周也得给家里打个电话我们只有一成的希望争取一下住晚想去看"]);
    const m = await mockPassage({ ...story, chapters: [{ ...ch, beats: [...ch.beats, beat] }] }, beat, {}, known);
    const line = m.lines.find((l) => l.zh.includes("哪怕"))!.zh;
    expect(line).not.toContain("稻城亚丁");
    expect(hasPattern(line, (await getPatterns()).get("napaye")!)).toBe(true);
  });
  it("pre-generates every generated beat of a chapter", async () => {
    const story = await getPlayable("shanghai-deal");
    const ch = story.chapters.find((c) => c.beats.some((b) => b.type === "generated"))!;
    const out = await generateChapter({ story, chapterId: ch.id });
    expect(Object.keys(out).length).toBeGreaterThan(0);
  });
});

describe("narrator", () => {
  it("is specific: uses weak points, the story and its cliffhanger", () => {
    const lines = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"].map((date) => mockNarratorLine({ moment: "chapter_intro", date, weakPoints: ["half_third"], story: { slug: "s", title: { zh: "见家长", en: "Meet the Family" }, chapterTitle: { zh: "第一顿饭", en: "First dinner" }, chapterNumber: 3, cliffhanger: "Dad says: tomorrow, 6 a.m., fishing." } }));
    expect(new Set(lines.map((l) => l.zh)).size).toBeGreaterThan(1); // varies by day
    expect(lines.some((l) => l.zh.includes("半三声") || l.zh.includes("第一顿饭") || l.en.includes("6 a.m."))).toBe(true);
  });
  it("returns a bilingual line through generateJson (mock)", async () => {
    const l = await narratorLine({ moment: "session_open", weakPoints: ["n_ng"], lastSession: { highlight: "used 毕竟 unprompted", streakDays: 3 } });
    expect(l.mock).toBe(true);
    expect(l.zh.length).toBeGreaterThan(4);
  });
});

describe("scenes", () => {
  it("resolves a live scene beat from ids and builds trusted instructions", async () => {
    const story = await getPlayable("meet-the-family");
    const ch = story.chapters.find((c) => c.beats.some((b) => b.type === "live_scene"))!;
    const beat = ch.beats.find((b) => b.type === "live_scene")!;
    const scene = await resolveScene({ kind: "beat", slug: story.slug, chapterId: ch.id, beatId: beat.id }, undefined, { partnerName: "小雨" });
    expect(scene.info.maxMinutes).toBeLessThanOrEqual(4);
    const instr = buildInstructions({ scene, memory: { facts: ["Ivan 会弹吉他"], relationship: 60 }, partnerName: "小雨" });
    expect(instr).toContain("Ivan 会弹吉他");
    expect(instr).toContain("Recast");
    expect(instr).not.toContain("{partnerName}");
  });
  it("resolves side quests and companions; rejects the partner as a companion", async () => {
    const sq = await resolveScene({ kind: "side_quest", id: "sq-pharmacy" }, undefined, {});
    expect(sq.kind).toBe("side_quest");
    const c = await resolveScene({ kind: "companion", slug: "meet-the-family", characterId: "ajie" }, undefined, {});
    expect(c.kind).toBe("free_talk");
    await expect(resolveScene({ kind: "companion", slug: "meet-the-family", characterId: "partner" }, undefined, {})).rejects.toThrow();
  });
  it("mock turns match intent and wrap up after a few turns", async () => {
    expect(detectIntent("阿姨好！")).toBe("greet");
    expect(detectIntent("这个多少钱？")).toBe("price");
    expect(detectIntent("不用不用，太客气了")).toBe("refuse");
    const scene = await resolveScene({ kind: "side_quest", id: "sq-sim-card" }, undefined, {});
    const r = mockSceneTurn(scene, [], "你好，我想办一张电话卡。", {});
    expect(r.zh.length).toBeGreaterThan(2);
    const reply = await sceneTurn({ scene, history: [], userText: "你好" });
    expect(reply.speaker).toBe("sq_char");
  });
  it("judges from the transcript: effort passes, silence fails", async () => {
    const scene = await resolveScene({ kind: "side_quest", id: "sq-sim-card" }, undefined, {});
    const good = await mockJudge(scene, [
      { speaker: "you", zh: "你好，我想办一张电话卡，这是我的护照。" },
      { speaker: "you", zh: "有没有便宜一点儿的套餐？流量多少？" },
      { speaker: "you", zh: "与其办贵的，不如办这个五十块的。" },
      { speaker: "you", zh: "每个月五十块对吧？号码是多少？" },
    ]);
    expect(good.success).toBe(true);
    expect(good.patternsUsed).toContain("yuqiburu");
    const bad = await judgeScene(scene, [{ speaker: "you", zh: "好" }]);
    expect(bad.success).toBe(false);
  });
  it("extracts simple Chinese facts in mock mode", () => {
    const m = mockExtract([{ speaker: "you", zh: "我叫伊万，我是美国人，我特别喜欢弹吉他。" }, { speaker: "mom", zh: "我喜欢做饭" }], true);
    expect(m.facts.map((f) => f.fact)).toEqual(expect.arrayContaining(["Ivan 的中文名叫伊万", "Ivan 是美国人"]));
    expect(m.facts.some((f) => f.fact.includes("做饭"))).toBe(false); // the character's own lines are ignored
  });
});

describe("remix, life hooks and signing", () => {
  it("produces a signed 3-chapter remix whose live scene resolves through the signature", async () => {
    const { story } = await generateRemix({ premise: "I open a guitar shop in Chengdu", id: "t1" });
    expect(story.chapters).toHaveLength(3);
    expect(verifyStory(story)).toBe(true);
    const ch = story.chapters[1]!;
    const live = ch.beats.find((b) => b.type === "live_scene")!;
    const scene = await resolveScene({ kind: "beat", slug: story.slug, chapterId: ch.id, beatId: live.id }, JSON.parse(JSON.stringify(story)), {});
    expect(scene.kind).toBe("scene");
    const tampered = { ...story, title: { zh: "改", en: "edited" } };
    await expect(resolveScene({ kind: "beat", slug: story.slug, chapterId: ch.id, beatId: live.id }, tampered, {})).rejects.toThrow();
  });
  it("writes a life-hook rehearsal chapter with a live scene", async () => {
    const chapter = await generateLifeHookChapter({ event: "Video call with her parents", date: "Sunday", partnerName: "小雨" });
    expect(chapter.beats.some((b) => b.type === "live_scene")).toBe(true);
    const story = await lifeHookStory(chapter, { id: "x" });
    expect(verifyStory(story)).toBe(true);
    expect(verifyStory(signStory({ ...story, tagline: "changed" }))).toBe(true);
  });
});

describe("companions and arcade", () => {
  it("lists companions (never the partner) with a starter", async () => {
    const cs = await listCompanions();
    expect(cs.some((c) => c.id === "partner")).toBe(false);
    expect(cs.filter((c) => c.starter)).toHaveLength(1);
  });
  it("has quick-play configs for most games", async () => {
    const pools = await arcadePools();
    expect(Object.keys(pools).length).toBeGreaterThanOrEqual(15);
  });
});
