/**
 * The Narrator (说书人): one persistent storyteller who opens sessions, introduces
 * stories and chapters and comments on Ivan's progress (spec principle 5, the Primer
 * table). Warm, witty, a little mischievous; specific, never generic.
 *
 * `narratorLine` is exported for the Today screen (M6) as well as the story player.
 * Live mode asks Claude (fast tier) for one short bilingual line. Mock mode picks
 * from a template bank filled with the learner's real data (weak points, last
 * session, the story's actual cliffhanger), varied by date and context so it doesn't
 * repeat itself every day.
 */
import "server-only";
import { z } from "zod";
import { generateJson } from "@/server/ai/text";
import { fillNames } from "@/lib/story/playable";

export const NarratorMoment = z.enum(["session_open", "story_intro", "chapter_intro", "chapter_end", "story_end"]);
export type NarratorMoment = z.infer<typeof NarratorMoment>;

export const NarratorInput = z.object({
  moment: NarratorMoment.default("session_open"),
  learnerModel: z.object({
    estLevel: z.string().max(4).optional(),
    hskBand: z.number().int().min(1).max(7).optional(),
    knownWordCount: z.number().int().min(0).optional(),
    structuresUsed: z.array(z.string().max(40)).max(40).optional(),
  }).optional(),
  weakPoints: z.array(z.string().max(40)).max(8).default([]),
  lastSession: z.object({
    date: z.string().max(30).optional(),
    minutes: z.number().min(0).max(300).optional(),
    highlight: z.string().max(140).optional(), // e.g. "used 毕竟 unprompted"
    struggled: z.string().max(140).optional(),
    streakDays: z.number().int().min(0).max(3650).optional(),
  }).optional(),
  story: z.object({
    slug: z.string().max(80),
    title: z.object({ zh: z.string().max(40), en: z.string().max(80) }),
    tagline: z.string().max(300).optional(),
    chapterTitle: z.object({ zh: z.string().max(40), en: z.string().max(80) }).optional(),
    chapterNumber: z.number().int().optional(),
    cliffhanger: z.string().max(300).optional(),
  }).optional(),
  partnerName: z.string().max(16).optional(),
  date: z.string().max(30).optional(),
});
export type NarratorInput = z.input<typeof NarratorInput>;

export const NarratorLine = z.object({ zh: z.string().min(1), en: z.string().min(1), mood: z.enum(["warm", "wry", "mischievous", "proud"]).default("warm") });
export type NarratorLine = z.infer<typeof NarratorLine>;

/** Friendly names for weak-point ids (learner model) in both languages. */
const WEAK_NAMES: Record<string, { zh: string; en: string }> = {
  half_third: { zh: "半三声", en: "the half third tone" },
  neutral_tone: { zh: "轻声", en: "neutral tones" },
  n_ng: { zh: "前后鼻音", en: "-n versus -ng" },
  u_umlaut: { zh: "ü", en: "the ü sound" },
  aspiration: { zh: "送气音", en: "b/d/g versus p/t/k" },
  complex_sentences: { zh: "长句子", en: "longer sentences" },
  male_register: { zh: "说话的语气", en: "a more relaxed, masculine register" },
  fast_speech: { zh: "快语速", en: "fast speech" },
};
function weakName(id: string | undefined) {
  return (id && WEAK_NAMES[id]) || { zh: "那个老毛病", en: "that old habit" };
}

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

type Tpl = (d: { story: string; storyEn: string; chapter: string; chapterEn: string; weak: { zh: string; en: string }; highlight?: string; cliff?: string; streak?: number; partner: string }) => NarratorLine;

const BANK: Record<NarratorMoment, Tpl[]> = {
  session_open: [
    (d) => ({ zh: `又见面了。上次你的${d.weak.zh}还差一点儿火候，今天我们偷偷练一练，别告诉别人。`, en: `Back again. Last time ${d.weak.en} was nearly there; today we'll sneak in some practice. Don't tell anyone.`, mood: "mischievous" }),
    // Highlights are usually English ("15 cards at 100% first try"); only quote them in
    // the Chinese line when they are Chinese, so the line never mixes languages.
    (d) => ({ zh: d.highlight ? (/[A-Za-z]/.test(d.highlight) ? `上次你的进步，我都记下了。说书的人最爱这种进步。` : `我还记得上次：${d.highlight}。说书的人最爱这种进步。`) : `茶已经泡好了。今天的故事，有人在等你。`, en: d.highlight ? `I still remember last time: ${d.highlight}. Storytellers live for progress like that.` : `The tea's poured. Someone in today's story is waiting for you.`, mood: "proud" }),
    (d) => ({ zh: d.streak && d.streak > 1 ? `连续${d.streak}天了。我不说"真棒"，我说：故事越来越好看了。` : `十五分钟，一个故事，一点点进步。开始吧？`, en: d.streak && d.streak > 1 ? `${d.streak} days running. I won't say "great job"; I'll say the story keeps getting better.` : `Fifteen minutes, one story, a little progress. Shall we?`, mood: "warm" }),
    (d) => ({ zh: `${d.story}那边出事了，你一走，大家都乱了。回去看看？`, en: `Things went sideways in ${d.storyEn} the moment you left. Shall we go back?`, mood: "wry" }),
  ],
  story_intro: [
    (d) => ({ zh: `从前……不对，就是现在。这个故事叫《${d.story}》，主角是你。`, en: `Once upon a time… no, right now. This story is called ${d.storyEn}, and you're the lead.`, mood: "mischievous" }),
    (d) => ({ zh: `《${d.story}》：听好每一句话，有的人说的是一回事，想的是另一回事。`, en: `${d.storyEn}: listen closely. Some people say one thing and mean another.`, mood: "wry" }),
  ],
  chapter_intro: [
    (d) => ({ zh: `《${d.chapter}》。记住：${d.weak.zh}今天会出场，你准备好了。`, en: `"${d.chapterEn}". Remember: ${d.weak.en} shows up today, and you're ready for it.`, mood: "warm" }),
    (d) => ({ zh: d.cliff ? `上回说到……${d.cliff.slice(0, 40)}。好，接着讲。` : `新的一章：《${d.chapter}》。别急，慢慢听。`, en: d.cliff ? `Last time… ${d.cliff.slice(0, 80)}. Right, on we go.` : `A new chapter: "${d.chapterEn}". No rush; listen first.`, mood: "mischievous" }),
    (d) => ({ zh: `这一章，开口比听懂更重要。说错了也没关系，${d.partner}不会笑你……大概。`, en: `This chapter, speaking matters more than understanding. Mistakes are fine; ${d.partner} won't laugh… probably.`, mood: "mischievous" }),
  ],
  chapter_end: [
    (d) => ({ zh: `这一章就到这儿。${d.cliff ? "可是……你也听见了吧？" : "下回分解。"}`, en: `That's the chapter. ${d.cliff ? "But… you heard that too, didn't you?" : "To be continued."}`, mood: "mischievous" }),
    (_d) => ({ zh: `欲知后事如何，且听下回分解。先看看你今天说得最好的一句。`, en: `What happens next? Tune in next time. First, your best line today.`, mood: "proud" }),
  ],
  story_end: [
    (d) => ({ zh: `《${d.story}》讲完了。可故事里的人，会一直记得你。`, en: `${d.storyEn} is over. But the people in it will remember you.`, mood: "warm" }),
  ],
};

export function mockNarratorLine(input: NarratorInput): NarratorLine {
  const i = NarratorInput.parse(input);
  const partner = i.partnerName ?? "小雨";
  const d = {
    story: i.story?.title.zh ?? "见家长",
    storyEn: i.story?.title.en ?? "the story",
    chapter: i.story?.chapterTitle?.zh ?? i.story?.title.zh ?? "新的一章",
    chapterEn: i.story?.chapterTitle?.en ?? i.story?.title.en ?? "a new chapter",
    weak: weakName(i.weakPoints[0]),
    highlight: i.lastSession?.highlight,
    cliff: i.story?.cliffhanger ? fillNames(i.story.cliffhanger, { partnerName: partner }) : undefined,
    streak: i.lastSession?.streakDays,
    partner,
  };
  const bank = BANK[i.moment];
  // Vary by day and context, so two sessions in a row don't open the same way.
  const seed = `${i.date ?? new Date().toISOString().slice(0, 10)}|${i.moment}|${i.story?.slug ?? ""}|${i.story?.chapterNumber ?? 0}|${i.weakPoints.join(",")}`;
  return bank[hash(seed) % bank.length]!(d);
}

const SYSTEM = `You are 说书人, the Narrator of Primer, a Mandarin tutor for one adult learner, Ivan (B1, musician, builder, visiting his partner's family in Anhui next year).
Persona: a warm, witty, slightly mischievous traditional storyteller who knows Ivan well. You remember his history and talk about it specifically.
Write ONE line: simple Chinese (HSK 1-4, at most 40 characters) plus a natural English rendering. Be specific to the data you're given; never generic praise like "Good job!". No emojis.`;

export async function narratorLine(input: NarratorInput): Promise<NarratorLine & { mock: boolean }> {
  const i = NarratorInput.parse(input);
  const facts = [
    `Moment: ${i.moment}.`,
    i.story ? `Story: ${i.story.title.zh} (${i.story.title.en})${i.story.chapterTitle ? `, chapter ${i.story.chapterNumber ?? ""} ${i.story.chapterTitle.zh} (${i.story.chapterTitle.en})` : ""}.` : "",
    i.story?.cliffhanger ? `Last cliffhanger: ${fillNames(i.story.cliffhanger, { partnerName: i.partnerName })}` : "",
    i.lastSession ? `Last session: ${JSON.stringify(i.lastSession)}` : "No previous session data.",
    `Weak points: ${i.weakPoints.map((w) => weakName(w).en).join(", ") || "none recorded"}.`,
    i.learnerModel ? `Learner: ${JSON.stringify(i.learnerModel)}` : "",
    `Partner's name: ${i.partnerName ?? "小雨"}.`,
  ].filter(Boolean).join("\n");
  const res = await generateJson({ task: "story.narrator", schema: NarratorLine, system: SYSTEM, prompt: facts, tier: "fast", maxTokens: 300, mock: () => mockNarratorLine(i) });
  return { ...res.data, mock: res.mock };
}
