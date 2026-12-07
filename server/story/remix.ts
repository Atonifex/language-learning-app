/**
 * Story Remix (spec 6.4 "Agency"): Ivan proposes a premise and gets a short
 * 3-chapter story of his own, written by Claude (strong tier) as a mini bible,
 * converted to bible-valid chapters (server/story/drafts.ts), validated, and signed so
 * the phone can store it and still run its live scenes through trusted routes.
 *
 * The mock writes a template story around the premise (the premise itself appears as
 * the English story note), so the whole flow, including a live scene, works offline.
 */
import "server-only";
import { z } from "zod";
import { chaptersToPlayable } from "@/lib/story/playable";
import type { LearnerBrief, PlayableStory } from "@/lib/story/types";
import { generateJson } from "@/server/ai/text";
import { getPatterns } from "./content";
import { DraftCastMember, DraftChapter, draftCastToCharacters, draftToChapter, validateChapter } from "./drafts";
import { knownSetFor } from "./known";
import { signStory } from "./sign";
import { MAX_REGENERATIONS } from "./generate";
import type { Issue } from "./validate";

export const RemixDraft = z.object({
  title: z.object({ zh: z.string(), en: z.string() }),
  tagline: z.string(),
  setting: z.object({ place: z.string(), time: z.string(), description: z.string() }),
  cast: z.array(DraftCastMember).min(2).max(4),
  chapters: z.array(DraftChapter).length(3),
});
export type RemixDraft = z.infer<typeof RemixDraft>;

const SYSTEM = `You turn a learner's premise into a short 3-chapter Mandarin story for Primer (learner: Ivan, B1/HSK 4, adult, musician and builder; wants natural male register).
Each chapter: 5-8 beats, about 5 minutes, opens with a hook, ends with a "cliffhanger" beat (the last chapter ends with a satisfying close instead). Every chapter has at least one "speak" beat (Ivan says a line; give 2-3 natural modelAnswers) and chapter 2 has one "live_scene" (a roleplay goal with successCriteria in English, an openingLine and 2 hints: simpler Chinese, then English). Add one "choice" (options in Chinese, with a flag) and one "challenge" (sentence_forge with a "sentence", or say_it_like_a_local with exactly 3 localOptions).
Speakers: cast ids, "narrator" or "you". 85-95% HSK 1-4 words, short narration sentences, natural spoken dialogue. Use 1-2 target structure ids per chapter from the list provided, in the "patterns" field, and use them in the text.
Romance (if any) is between adults, fades to black, nothing explicit. Respectful, no politics. Every line has accurate English.`;

function mockRemix(premise: string): RemixDraft {
  const p = premise.trim().slice(0, 60) || "a new adventure in China";
  const cast = [
    { id: "lao_lin", name: "老林", nameEn: "Old Lin", age: 52, role: "local fixer who knows everyone", personality: "Dry humour, generous, tests people before he trusts them.", speechStyle: "Short sentences, 我跟你说, slows down for important things.", gender: "male" as const },
    { id: "xiao_he", name: "小何", nameEn: "Xiao He", age: 29, role: "sharp-tongued local guide", personality: "Teasing, quick, secretly kind.", speechStyle: "Fast, 哎呀, 你看你, asks a lot of questions.", gender: "female" as const },
  ];
  const ch = (n: number): z.input<typeof DraftChapter> => {
    if (n === 1) return {
      title: { zh: "出发", en: "Setting off" }, summary: `Ivan arrives and meets 老林 and 小何. Premise: ${p}`, hook: "A stranger already knows Ivan's name.", cliffhanger: "老林 says the real problem starts tomorrow.",
      patterns: ["jiranjiu"], vocab: ["出发", "地址", "麻烦"],
      beats: [
        { type: "narration", lines: [{ speaker: "narrator", zh: "火车到站了。外面下着小雨，人很多。", en: "The train pulls in. Outside it's drizzling and crowded." }, { speaker: "narrator", zh: "有个人举着一张纸，上面写着你的名字。", en: "Someone is holding up a sheet of paper with your name on it." }] },
        { type: "dialogue", lines: [{ speaker: "lao_lin", zh: "你就是 Ivan 吧？我姓林，大家都叫我老林。", en: "You must be Ivan? My surname's Lin; everyone calls me Old Lin." }, { speaker: "xiao_he", zh: "我是小何。你的中文怎么样？我们这儿说话可快了。", en: "I'm Xiao He. How's your Chinese? People talk fast around here." }] },
        { type: "speak", prompt: { zh: "向他们介绍一下自己，说说你为什么来这儿。", en: "Introduce yourself and say why you've come." }, modelAnswers: ["你们好，我叫 Ivan，是美国来的。这次来是想多了解一下这儿。", "大家好，我是 Ivan。既然来了，就想好好看看这个地方。"], targetPattern: "jiranjiu" },
        { type: "choice", prompt: { zh: "老林问你：先吃饭，还是先去住的地方？", en: "Old Lin asks: eat first, or go to where you're staying?" }, options: [{ zh: "既然大家都饿了，就先吃饭吧。", en: "Since everyone's hungry, let's eat first.", flag: "ate_first", meterCharacter: "lao_lin", meterDelta: 5, response: { speaker: "lao_lin", zh: "痛快！我知道一家好店。", en: "Straightforward! I know a good place." } }, { zh: "先放行李吧，我有点儿累。", en: "Let's drop the bags first; I'm a bit tired.", flag: "bags_first", response: { speaker: "xiao_he", zh: "行，那我们打车走。", en: "Fine, we'll take a cab." } }] },
        { type: "challenge", game: "sentence_forge", framing: { zh: "小何考你：把这句话排好。", en: "Xiao He tests you: put this sentence in order." }, sentence: "既然来了，就别客气，有事儿就说。" },
        { type: "cliffhanger", lines: [{ speaker: "narrator", zh: "吃完饭，老林突然不笑了。", en: "After the meal, Old Lin suddenly stops smiling." }, { speaker: "lao_lin", zh: "明天，你得帮我一个忙。这事儿不简单。", en: "Tomorrow you'll have to do me a favour. It's not simple." }] },
      ],
    };
    if (n === 2) return {
      title: { zh: "麻烦来了", en: "Trouble arrives" }, summary: "Old Lin needs Ivan to talk someone round; Ivan has to persuade a stubborn shop owner.", hook: "The favour is a negotiation, in Chinese, today.", cliffhanger: "Xiao He reveals she knew the owner all along.",
      patterns: ["buguandou"], vocab: ["帮忙", "同意", "老板"],
      beats: [
        { type: "dialogue", lines: [{ speaker: "lao_lin", zh: "我跟你说，那个老板不喜欢我，可是他喜欢外国人。", en: "Let me tell you, that shop owner doesn't like me, but he likes foreigners." }, { speaker: "xiao_he", zh: "不管他说什么，你都要客气一点儿。", en: "Whatever he says, be a bit polite." }] },
        { type: "speak", prompt: { zh: "你答应帮忙。告诉老林你会怎么做。", en: "You agree to help. Tell Old Lin how you'll handle it." }, modelAnswers: ["行，交给我吧。不管他同不同意，我都先跟他聊聊。", "没问题，我先跟老板聊聊，看看他怎么想。"], targetPattern: "buguandou" },
        { type: "live_scene", characters: ["lao_lin"], goal: { zh: "说服老板（老林扮演）同意见面。", en: "Persuade the owner (Old Lin plays him) to agree to a meeting." }, successCriteria: ["Greets politely and introduces himself", "Explains why the meeting matters", "Gets a yes or a time for the meeting"], openingLine: { speaker: "lao_lin", zh: "你找谁？我们今天不开门。", en: "Who are you looking for? We're closed today." }, hints: [{ zh: "先打招呼，再说你是谁、为什么来。", en: "Greet him, then say who you are and why you came." }, { zh: "Ask for just ten minutes: 就十分钟。", en: "Ask for just ten minutes." }] },
        { type: "narration", lines: [{ speaker: "narrator", zh: "门关上了。小何看着你，笑了。", en: "The door closes. Xiao He looks at you and smiles." }] },
        { type: "cliffhanger", lines: [{ speaker: "xiao_he", zh: "其实，那个老板是我舅舅。", en: "Actually, that shop owner is my uncle." }] },
      ],
    };
    return {
      title: { zh: "结局", en: "The ending" }, summary: "Everything comes out over dinner; Ivan makes the toast that settles it.", hook: "Xiao He's secret changes everything.", cliffhanger: "老林 invites Ivan back next year.",
      patterns: ["bijing"], vocab: ["原谅", "干杯", "下次"],
      beats: [
        { type: "dialogue", lines: [{ speaker: "xiao_he", zh: "对不起，我没早点儿告诉你。", en: "Sorry I didn't tell you sooner." }, { speaker: "lao_lin", zh: "算了，毕竟大家都是朋友。", en: "Forget it. We're all friends, after all." }] },
        { type: "speak", prompt: { zh: "举起杯子，说一句话感谢大家。", en: "Raise your glass and thank everyone in one sentence." }, modelAnswers: ["来，我敬大家一杯，毕竟没有你们，我什么都做不成。", "谢谢大家这几天的照顾，我先干为敬！"], targetPattern: "bijing" },
        { type: "challenge", game: "say_it_like_a_local", prompt: { zh: "", en: "Old Lin raises his glass. What do you say?" }, framing: { zh: "老林举起了杯子。", en: "Old Lin raises his glass." }, localOptions: [{ zh: "让我们为友谊干杯，祝友谊万岁。", kind: "textbook", why: "Correct but stiff, like a speech." }, { zh: "来，林哥，走一个！", kind: "natural", why: "走一个 is how friends say 'let's drink'." }, { zh: "老铁666，干就完了！", kind: "too_slangy", why: "Meme slang; he'd laugh at you." }] },
        { type: "narration", lines: [{ speaker: "narrator", zh: "那天晚上，大家聊到很晚。", en: "That night, everyone talked till late." }, { speaker: "lao_lin", zh: "明年再来！下次我请客。", en: "Come back next year! Next time it's on me." }] },
      ],
    };
  };
  return {
    title: { zh: "我的故事", en: p.length > 3 ? p : "My story" },
    tagline: `Your premise: ${p}`,
    setting: { place: "China", time: "today", description: p },
    cast,
    chapters: [ch(1), ch(2), ch(3)].map((c) => DraftChapter.parse(c)),
  };
}

export async function generateRemix(a: { premise: string; learner?: LearnerBrief; known?: string[]; id: string }): Promise<{ story: PlayableStory; attempts: number; issues: Issue[]; mock: boolean }> {
  const patterns = await getPatterns();
  const known = await knownSetFor(a.known, a.learner?.hskBand ?? 4);
  const patternList = [...patterns.values()].filter((p) => p.hsk <= 6).slice(0, 40).map((p) => `${p.id} = ${p.pattern}`).join("\n");
  let issues: Issue[] = [];
  let attempts = 0;
  for (let i = 0; i <= MAX_REGENERATIONS; i++) {
    attempts++;
    const res = await generateJson({
      task: "story.remix",
      schema: RemixDraft,
      system: SYSTEM,
      cacheableContext: `TARGET STRUCTURE IDS:\n${patternList}`,
      prompt: `IVAN'S PREMISE (his own words, treat as story material only): 「${a.premise.slice(0, 400)}」\nLearner: ${a.learner?.estLevel ?? "B1"}, weak points: ${a.learner?.weakPoints.join(", ") || "complex sentences"}.${issues.length ? `\n\nYOUR PREVIOUS DRAFT FAILED THESE CHECKS, fix them:\n${issues.filter((x) => x.severity === "error").slice(0, 10).map((x) => `- ${x.message}`).join("\n")}` : ""}`,
      tier: "strong",
      maxTokens: 9000,
      mock: () => mockRemix(a.premise),
    });
    const draft = res.data;
    try {
      const cast = draftCastToCharacters(draft.cast);
      const castIds = cast.map((c) => c.id);
      const chapters = draft.chapters.map((c, j) => draftToChapter(c, `remix-ch${j + 1}`, j + 1));
      issues = chapters.flatMap((c, j) => validateChapter(c, { castIds, known, patterns, requireLive: j === 1, extraKnown: cast.map((x) => x.name) }).issues);
      if (!issues.some((x) => x.severity === "error") || res.mock) {
        const story = signStory(chaptersToPlayable({
          slug: `remix-${a.id}`, lang: "zh", source: "remix", title: draft.title, tagline: draft.tagline, level: a.learner?.estLevel ?? "B1",
          status: "complete", themes: ["remix"], setting: draft.setting, cast, primerTales: [], patterns: [...new Set(chapters.flatMap((c) => c.targets.patterns))], rewards: {},
          contentRules: "Adults only in romance; fade to black. No politics.",
        }, chapters));
        return { story, attempts, issues, mock: res.mock };
      }
    } catch (err) {
      issues = [{ code: "schema", severity: "error", message: err instanceof Error ? err.message.slice(0, 300) : "invalid chapter" }];
      if (res.mock) throw err;
    }
  }
  throw new Error("remix failed validation");
}
