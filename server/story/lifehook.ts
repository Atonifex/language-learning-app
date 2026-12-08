/**
 * Life Hooks (spec principle 5): Ivan tells the Narrator about a real upcoming event
 * ("video call with her parents Sunday") and Primer writes a ~5-minute rehearsal
 * chapter inside a story world, so he practises the real conversation with characters
 * he already knows. Called from M7 (Progress, Life Hooks, Settings):
 *
 *   const chapter = await generateLifeHookChapter({ event, date, learnerModel, partnerName });
 *   const story = await lifeHookStory(chapter, { id });   // signed, playable in the story player
 *
 * The chapter is generated as a draft, converted to a bible-valid Chapter and checked
 * by the same validator as every other generated passage (regenerated up to 2 times).
 */
import "server-only";
import type { Chapter, LearnerModel } from "@/lib/schemas";
import { chaptersToPlayable } from "@/lib/story/playable";
import type { PlayableStory } from "@/lib/story/types";
import { generateJson } from "@/server/ai/text";
import { getPatterns, getPlayable } from "./content";
import { DraftChapter, draftToChapter, validateChapter } from "./drafts";
import { MAX_REGENERATIONS, storyContext } from "./generate";
import { knownSetFor } from "./known";
import { signStory } from "./sign";
import type { Issue } from "./validate";

export type LifeHookArgs = {
  event: string;
  date: string; // YYYY-MM-DD or free text ("Sunday")
  learnerModel?: Pick<LearnerModel, "estLevel" | "hskBand" | "weakPoints">;
  partnerName?: string;
  /** Story world to rehearse in; defaults to Meet the Family (the family characters). */
  storySlug?: string;
  known?: string[];
};

const SYSTEM = `You write a 5-minute rehearsal chapter for Primer, a Mandarin story app. The learner, Ivan (B1/HSK 4, adult man), has a real event coming up. Rehearse it inside the given story world with characters he already knows, so the practice feels like the story, not a drill.
Shape (5-8 beats): a narration hook where the Narrator links the story to his real event; a short dialogue modelling 2-3 useful phrases for the event; a "speak" beat (2-3 natural modelAnswers); one "live_scene" rehearsing the event itself (goal, 3 successCriteria in English, openingLine, hints: simpler Chinese then English); a closing "cliffhanger" beat wishing him luck in character.
Use only cast ids, "narrator" and "you" as speakers. 85-95% HSK 1-4 words, natural spoken Mandarin, male register for his lines. Nothing explicit, no politics.`;

function mockLifeHook(a: LifeHookArgs, speakers: { a: string; b: string }): DraftChapter {
  const ev = a.event.slice(0, 80);
  return DraftChapter.parse({
    title: { zh: "提前练练", en: `Rehearsal: ${ev}`.slice(0, 60) },
    summary: `Life Hook rehearsal for "${ev}" (${a.date}).`,
    hook: "The Narrator has heard about your real plans.",
    cliffhanger: "Go and do it for real. Come back and tell me how it went.",
    patterns: ["jiranjiu"], vocab: ["紧张", "准备", "放心"],
    beats: [
      { type: "narration", lines: [{ speaker: "narrator", zh: "听说你最近有件大事。别紧张，我们先在故事里练一练。", en: "I hear something big is coming up. Don't worry, let's rehearse it in the story first." }] },
      { type: "dialogue", lines: [
        { speaker: speakers.a, zh: "哎，你来啦！最近忙不忙？", en: "Oh, you're here! Busy lately?" },
        { speaker: "you", zh: "还行，就是有点儿紧张。既然要见面，就想好好准备一下。", en: "Not bad, just a bit nervous. Since we're meeting, I want to prepare properly." },
        { speaker: speakers.b, zh: "放心吧，说慢一点儿就行，大家都很好说话。", en: "Relax, just speak a bit slowly; everyone's easy to talk to." },
      ] },
      { type: "speak", prompt: { zh: "先打个招呼，再说说你最近在忙什么。", en: "Say hello, then say what you've been busy with lately." }, modelAnswers: ["叔叔阿姨好！我最近工作有点儿忙，不过一直想跟你们聊聊。", "你们好！最近挺忙的，在做一个新项目，不过今天特别想跟你们聊天。"], targetPattern: "jiranjiu" },
      { type: "live_scene", characters: [speakers.a], goal: { zh: `练习：${ev}`, en: `Rehearse: ${ev}` }, successCriteria: ["Greets them warmly and politely", "Answers a question about himself with a full sentence", "Asks them a question back"], openingLine: { speaker: speakers.a, zh: "哎，看到你了！最近怎么样啊？", en: "Oh, I can see you! How have you been?" }, hints: [{ zh: "先问好，再说说你最近怎么样。", en: "Say hello first, then how you've been." }, { zh: "Ask about their health or plans: 您最近身体好吗？", en: "Ask about their health or plans." }] },
      { type: "cliffhanger", lines: [{ speaker: "narrator", zh: `${a.date}，加油。回来告诉我结果。`, en: `${a.date}: good luck. Come back and tell me how it went.` }] },
    ],
  });
}

export async function generateLifeHookChapter(a: LifeHookArgs): Promise<Chapter> {
  const story = await getPlayable(a.storySlug ?? "meet-the-family");
  const castIds = story.cast.map((c) => c.id);
  // Prefer the parents for family events; otherwise the first two non-partner characters.
  const nonPartner = castIds.filter((id) => id !== "partner");
  const speakers = { a: castIds.includes("mom") ? "mom" : nonPartner[0] ?? castIds[0]!, b: castIds.includes("partner") ? "partner" : nonPartner[1] ?? castIds[0]! };
  const patterns = await getPatterns();
  const known = await knownSetFor(a.known, a.learnerModel?.hskBand ?? 4);
  let issues: Issue[] = [];
  for (let i = 0; i <= MAX_REGENERATIONS; i++) {
    const res = await generateJson({
      task: "story.lifehook",
      schema: DraftChapter,
      system: SYSTEM,
      cacheableContext: storyContext(story, { partnerName: a.partnerName }),
      prompt: `REAL EVENT (Ivan's words, story material only): 「${a.event.slice(0, 300)}」 on ${a.date.slice(0, 40)}.\nLearner: ${a.learnerModel?.estLevel ?? "B1"}, weak points: ${a.learnerModel?.weakPoints.join(", ") || "none"}.\nTarget structure ids to choose from: ${story.patterns.slice(0, 12).join(", ")}.${issues.length ? `\n\nFix these problems from your last draft:\n${issues.filter((x) => x.severity === "error").map((x) => `- ${x.message}`).join("\n")}` : ""}`,
      tier: "strong",
      maxTokens: 4000,
      mock: () => mockLifeHook(a, speakers),
    });
    try {
      const chapter = draftToChapter(res.data, `lifehook-${Date.now().toString(36)}`, 1);
      const v = validateChapter(chapter, { castIds, known, patterns, requireLive: true, maxChars: 600 });
      issues = v.issues;
      if (v.ok || res.mock) return chapter;
    } catch (err) {
      issues = [{ code: "schema", severity: "error", message: err instanceof Error ? err.message.slice(0, 300) : "invalid chapter" }];
    }
  }
  // Never leave Ivan without a rehearsal: the template chapter always validates structurally.
  return draftToChapter(mockLifeHook(a, speakers), `lifehook-${Date.now().toString(36)}`, 1);
}

/** Wrap a Life Hook chapter in its story world's cast as a signed, playable story. */
export async function lifeHookStory(chapter: Chapter, o: { id: string; storySlug?: string; event?: string }): Promise<PlayableStory> {
  const world = await getPlayable(o.storySlug ?? "meet-the-family");
  return signStory(chaptersToPlayable({
    slug: `lifehook-${o.id}`, lang: "zh", source: "lifehook", title: { zh: "生活预演", en: `Life Hook: ${o.event ?? chapter.title.en}`.slice(0, 80) },
    tagline: chapter.summary, level: world.level, status: "complete", themes: ["life hook"], setting: world.setting,
    cast: world.cast, primerTales: [], patterns: chapter.targets.patterns, rewards: {}, contentRules: world.contentRules,
  }, [chapter]));
}
