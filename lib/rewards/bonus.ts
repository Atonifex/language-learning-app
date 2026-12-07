/**
 * Surprise chest contents. Rewards that teach something (a fun fact, a fast-speech
 * "gem", a postcard from a story character) keep the surprise useful instead of empty
 * points, and they give a taste of the stories (curiosity is the real hook, spec
 * principle 2).
 *
 * Postcards use the Meet the Family cast (content/zh/stories/meet-the-family); the
 * partner's name is a placeholder filled from the profile ({partnerName}).
 */
import fastSpeech from "@/content/zh/curriculum/fast-speech.json";
import type { ChestKind, Rng } from "./schedule";

export type ChestContent =
  | { kind: "fun_fact"; title: string; zh?: string; text: string }
  | { kind: "fast_speech_gem"; title: string; careful: string; natural: string; romanization: string; en: string }
  | { kind: "postcard"; title: string; from: string; zh: string; en: string }
  | { kind: "double_xp"; title: string; cards: number };

export const FUN_FACTS: { zh?: string; text: string }[] = [
  { zh: "好", text: "好 is 女 (woman) + 子 (child) side by side." },
  { zh: "马马虎虎", text: "马马虎虎 (so-so) is literally “horse horse tiger tiger”." },
  { zh: "东西", text: "东西 (thing, stuff) is literally “east-west”." },
  { zh: "加油", text: "加油 (come on! you can do it!) literally means “add oil”." },
  { zh: "去吗？去！", text: "Mandarin has no all-purpose “yes”: you answer by repeating the verb. 去吗？— 去！" },
  { zh: "一会儿", text: "一 changes tone: yí before a 4th tone (yíhuìr), yì before the others (yìdiǎnr)." },
  { zh: "不客气", text: "不 becomes bú before a 4th tone: bú kèqi, bú duì, bú yào." },
  { zh: "吃了吗？", text: "吃了吗？ is a greeting, mostly among older people. It's not a dinner invitation." },
  { zh: "八", text: "8 (bā) sounds like 发 (fā, to prosper). The Beijing Olympics opened on 08/08/08 at 8:08 pm." },
  { zh: "四", text: "4 (sì) sounds like 死 (sǐ, death), so many buildings in China skip the 4th floor." },
  { zh: "520", text: "520 (wǔ èr líng) sounds like 我爱你 online, so 20 May is an unofficial Valentine's Day." },
  { zh: "太牛了", text: "牛 (cow) means awesome in slang: 太牛了！ = that's amazing!" },
  { zh: "你好", text: "A third tone before another third tone rises: nǐ hǎo is said ní hǎo." },
  { zh: "老外", text: "老外 is the everyday, usually friendly word for a foreigner. 外国人 is the neutral one." },
];

export const POSTCARDS: { from: string; zh: string; en: string }[] = [
  { from: "说书人 · The Narrator", zh: "记住一个词不难，难的是记住它说出来的味道。", en: "Remembering a word isn't hard. Remembering how it feels to say it is." },
  { from: "表弟 阿杰", zh: "哥，你中文进步挺快啊！下次吃饭你来点菜。", en: "Bro, your Chinese is getting good fast! Next dinner, you order." },
  { from: "舅舅 张建国", zh: "小伙子不错！来，下次咱俩喝一个。", en: "Not bad, young man! Next time, the two of us have a drink." },
  { from: "王阿姨（妈妈）", zh: "多吃点儿，学习辛苦了！", en: "Eat more, studying is hard work!" },
  { from: "奶奶", zh: "慢慢来，不着急。", en: "Take your time, no rush." },
  { from: "{partnerName}", zh: "我爸妈问你什么时候来，我说快了。", en: "My parents asked when you're coming. I said soon." },
];

type FastSpeechRow = { careful: string; natural: string; naturalRomanization: string; en: string; verified: boolean };

export function chestContent(kind: ChestKind, rng: Rng): ChestContent {
  switch (kind) {
    case "fun_fact": {
      const f = FUN_FACTS[rng.int(0, FUN_FACTS.length - 1)]!;
      return { kind, title: "Fun fact", ...f };
    }
    case "fast_speech_gem": {
      // Only gems the language auditor has verified.
      const rows = (fastSpeech as FastSpeechRow[]).filter((r) => r.verified);
      const g = rows[rng.int(0, Math.max(0, rows.length - 1))];
      if (!g) return chestContent("fun_fact", rng);
      return { kind, title: "Fast-speech gem", careful: g.careful, natural: g.natural, romanization: g.naturalRomanization, en: g.en };
    }
    case "postcard": {
      const p = POSTCARDS[rng.int(0, POSTCARDS.length - 1)]!;
      return { kind, title: "A postcard", ...p };
    }
    case "double_xp":
      return { kind, title: "Double XP!", cards: 10 };
  }
}
