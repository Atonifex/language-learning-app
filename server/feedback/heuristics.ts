/**
 * Rule-based detectors for common B1 Mandarin errors. They power the mock Feedback
 * Engine (no ANTHROPIC_API_KEY, unit tests, CI) and give the live engine a cheap
 * second opinion for praise, register and structures-used.
 *
 * Design choices:
 *  - Precision over recall. A false "error" on a correct sentence teaches the wrong
 *    thing and erodes trust (spec: "Never invent errors"), so every rule carries
 *    explicit exceptions for the valid look-alikes natives use (你说的很对, 好久没见了,
 *    住在北京, 这个咖啡, 第二个…). The eval's must-not-flag set guards this.
 *  - Each item's `original` is the whole utterance and `corrected` is the utterance
 *    with ONLY that fix applied. That keeps items independent (each can be shown,
 *    carded or logged alone) and makes the error-log signature the minimal diff.
 *  - Explanations stay under 25 words; the engine truncates anyway.
 */
import type { FeedbackCategory, FeedbackItem, RegisterMeter } from "@/lib/schemas";
import { REGISTER_PREFIX } from "@/lib/feedback/signature";
import { getPattern, registerAddsUsed, structuresUsed } from "./patterns";

const HAN = "\\p{Script=Han}";
const END = "(?=[，。！？,.!?；;~～]|$)"; // clause end lookahead
const PRON = "我们|你们|他们|她们|咱们|大家|我|你|他|她";

type Detector = {
  id: string;
  category: FeedbackCategory;
  severity: 1 | 2 | 3;
  confidence: number;
  explanation: string;
  /** Returns the corrected utterance, or null when the rule does not apply. */
  fix: (text: string) => string | null;
  natural?: (corrected: string) => string;
  advanced?: (text: string) => string | undefined;
  example_zh?: string;
  pattern_id?: string;
  sound?: string;
};

/** Replace the first match whose `guard` passes; null when nothing qualifies. */
function replaceFirst(text: string, re: RegExp, build: (m: RegExpExecArray) => string | null): string | null {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = g.exec(text))) {
    const rep = build(m);
    if (rep !== null) return text.slice(0, m.index) + rep + text.slice(m.index + m[0].length);
    if (m[0].length === 0) g.lastIndex++;
  }
  return null;
}

const swap = (re: RegExp, to: string) => (t: string) => (re.test(t) ? t.replace(re, to) : null);

// ---------------------------------------------------------------------------
// Grammar
// ---------------------------------------------------------------------------

const TIME_WORDS = "昨天|今天|明天|前天|后天|上周|下周|这周|上个星期|下个星期|上个月|下个月|去年|明年|今年|周末|刚才|早上|晚上|下午|上午|中午";
const ADJ = "忙|累|高兴|冷|热|贵|便宜|漂亮|开心|难|容易|远|近|饿|渴|困|好吃|好看|有意思|舒服|帅|聪明|安静|热闹|干净|方便";
const MOTION_V = "去|来|吃|看|买|做|说|喝|见|到|写|学|找|听|睡|打|回|玩";

const DETECTORS: Detector[] = [
  {
    id: "time_order",
    category: "grammar",
    severity: 2,
    confidence: 0.85,
    explanation: "Time words go before the verb (subject + time + verb), not at the end like English.",
    example_zh: "我昨天去了超市。",
    fix: (t) =>
      replaceFirst(t, new RegExp(`(^|[，。！？,!?])(${PRON})?([^，。！？,!?]{2,12}?)(${TIME_WORDS})(吧|吗|啊|呢)?${END}`, "u"), (m) => {
        const [, lead = "", subj = "", rest = "", time = "", part = ""] = m;
        // 等到明天 / 从今天 / 就是明天 / 截止到今天: the time word is an object or complement there.
        if (/(到|等|从|在|是|的|于|个|过|和|跟|或者|喜欢|讨厌|爱|只有|直到)$/u.test(rest)) return null;
        if (!new RegExp(`(${MOTION_V}|见面|上班|工作|开会|出发|回家|起床|结婚|下雨)`, "u").test(rest)) return null;
        // Time already said earlier (我昨天去了商店昨天): just drop the English-style repeat.
        if (new RegExp(`(${TIME_WORDS})`, "u").test(`${t.slice(0, m.index)}${lead}${rest}`)) return `${lead}${subj}${rest}${part}`;
        return `${lead}${subj}${time}${rest}${part}`;
      }),
  },
  {
    id: "zai_place_order",
    category: "grammar",
    severity: 2,
    confidence: 0.85,
    explanation: "Put 在 + place before the verb: 在北京工作. Only verbs like 住/坐/放 take 在 after them.",
    example_zh: "我在北京工作。",
    fix: (t) => replaceFirst(t, new RegExp(`(工作|学习|吃饭|见面|上班|看书|读书|上课|锻炼|买东西)在([${HAN}]{1,6}?)${END}`, "u"), (m) => `在${m[2]}${m[1]}`),
  },
  {
    id: "hen_missing",
    category: "grammar",
    severity: 2,
    confidence: 0.75,
    explanation: "Adjective predicates need a degree word: 我很忙. A bare adjective sounds like you're contrasting with something.",
    example_zh: "我今天很累。",
    fix: (t) => {
      const clauses = t.split(/[，。！？,.!?]/u).filter(Boolean);
      const re = new RegExp(`^(今天|现在|最近|这几天)?(${PRON}|天气|这儿|那儿|这里|那里|这个|那个|中文|汉语|工作|生活|房子|咖啡|菜)(今天|现在|最近)?(是)?(${ADJ})$`, "u");
      const hits = clauses.filter((c) => re.test(c));
      // 今天冷，昨天热: two bare adjectives in a row are a valid contrast.
      if (hits.length !== 1 || clauses.length > 1 && clauses.every((c) => re.test(c))) return null;
      const c = hits[0]!;
      const fixed = c.replace(re, (_m, a = "", b = "", d = "", _shi = "", adj = "") => `${a}${b}${d}很${adj}`);
      return t.replace(c, fixed);
    },
  },
  {
    id: "mei_le",
    category: "grammar",
    severity: 2,
    confidence: 0.8,
    explanation: "With 没 (didn't) drop 了: 没去, not 没去了. 了 marks something that happened.",
    example_zh: "我昨天没去。",
    fix: (t) =>
      replaceFirst(t, new RegExp(`没(有)?(${MOTION_V})([^，。！？了]{0,4}?)了${END}`, "u"), (m) => {
        const before = t.slice(0, m.index);
        // 好久没见了 / 已经三天没吃了: "haven't … for (time)" is correct with 了.
        if (/(好久|很久|好几天|多久|半天|已经|都|[一二三两四五六七八九十几多]+(天|年|个月|个星期|周))[^，。]{0,2}$/u.test(before)) return null;
        return `没${m[1] ?? ""}${m[2]}${m[3]}`;
      }),
  },
  {
    id: "le_habitual",
    category: "grammar",
    severity: 2,
    confidence: 0.75,
    explanation: "Habits in the past don't take 了: 常常去公园. 了 marks one completed event.",
    example_zh: "我小时候常常去公园。",
    fix: (t) =>
      replaceFirst(t, /(常常|经常|每天|总是|每次|每个周末|每年)([^，。！？了]{0,8}?)了/u, (m) => {
        if (/[死极坏完好]$/u.test(m[2] ?? "")) return null; // 累死了 is an exclamation
        if (!new RegExp(`(${MOTION_V})$`, "u").test(m[2] ?? "")) return null;
        return `${m[1]}${m[2]}`;
      }),
  },
  {
    id: "le_stative",
    category: "grammar",
    severity: 2,
    confidence: 0.75,
    explanation: "Thinking verbs like 觉得 / 认为 don't take 了 right after them.",
    example_zh: "我觉得很累。",
    fix: (t) => replaceFirst(t, new RegExp(`(觉得|认为|希望|以为)了(?=[${HAN}])`, "u"), (m) => m[1]!),
  },
  {
    id: "de_complement",
    category: "grammar",
    severity: 2,
    confidence: 0.8,
    explanation: "Use 得 after a verb to say how it's done: 跑得很快. 的 goes before nouns.",
    example_zh: "他跑得很快。",
    fix: (t) =>
      replaceFirst(t, /(跑|说|写|做|唱|走|学|讲|睡|起|长|玩|打|开|跳|来|考|笑|游|准备|回答|翻译|表现)的(很|非常|太|特别|真|挺|不错|快|慢|不太)/u, (m) => {
        const after = t.slice(m.index + m[0].length - (m[2] ?? "").length);
        // 你说的很对 / 你说的没错: 的 nominalises "what you said": standard usage.
        if (m[1] === "说" && /^(很|非常|真|挺)?(对|有道理|没错|是)/u.test(after)) return null;
        return `${m[1]}得${m[2]}`;
      }),
  },
  {
    id: "de_attributive",
    category: "grammar",
    severity: 2,
    confidence: 0.85,
    explanation: "Before a noun use 的, not 得: 漂亮的衣服.",
    example_zh: "她买了一件漂亮的衣服。",
    fix: swap(/(漂亮|好看|新|旧|红|有名|可爱|有意思|便宜|贵)得(衣服|书|车|房子|朋友|人|地方|电影|东西|女孩|男孩|手机|餐厅)/u, "$1的$2"),
  },
  {
    id: "er_liang",
    category: "grammar",
    severity: 2,
    confidence: 0.9,
    explanation: "Before a measure word, 'two' is 两: 两本书, 两个人. 二 is for counting and numbers like 十二.",
    example_zh: "我有两个哥哥。",
    fix: (t) =>
      replaceFirst(t, /二(个|本|张|件|只|条|杯|次|天|年|岁|斤|瓶|辆|块|分钟|小时|种|家|口|双|碗)/u, (m) => {
        const prev = t[m.index - 1] ?? "";
        if (/[0-9一二三四五六七八九十百千万零第]/u.test(prev)) return null; // 十二个, 第二个 (and 您二位 is idiomatic, so 位 is not in the list)
        return `两${m[1]}`;
      }),
  },
  {
    id: "shi_de_question",
    category: "grammar",
    severity: 2,
    confidence: 0.8,
    pattern_id: "shide",
    explanation: "Asking when/how/where a past event happened uses 是…的, not 了.",
    example_zh: "你是什么时候来中国的？",
    fix: (t) =>
      replaceFirst(t, /(什么时候|怎么|跟谁|和谁|在哪儿|在哪里|从哪儿|从哪里)([^，。？?]{0,8}?)(来|去|到|认识|开始|学|买|回来)了([^，。？?]{0,6})[？?]/u, (m) => {
        if (m[1] === "怎么" && !m[2] && !m[4]) return null; // 你怎么来了？ = "what brings you here?"
        if (t.slice(Math.max(0, m.index - 1), m.index) === "是") return null;
        return `是${m[1]}${m[2]}${m[3]}${m[4]}的？`;
      }),
  },
  {
    id: "shi_de_statement",
    category: "grammar",
    severity: 2,
    confidence: 0.8,
    pattern_id: "shide",
    explanation: "For details of a past event (when, how, where) use 是…的: 我是坐高铁来的.",
    example_zh: "我是坐高铁来的。",
    fix: (t) => {
      // Only 是 right after the subject or at clause start: 就是去了一趟 / 不是来了吗 are different 是.
      const withShi = replaceFirst(t, new RegExp(`(^|[，。！？]|${PRON})是([^，。！？是]{1,10}?)(来|去|到|认识|开始|买|学)了([^，。！？]{0,6})${END}`, "u"), (m) => `${m[1]}是${m[2]}${m[3]}${m[4]}的`);
      if (withShi) return withShi;
      // 我们在大学认识了 → 我们是在大学认识的 (the "where" is the point of the sentence).
      return replaceFirst(t, new RegExp(`(${PRON})在([^，。！？]{1,6}?)认识了${END}`, "u"), (m) => `${m[1]}是在${m[2]}认识的`);
    },
  },
  {
    id: "separable_verb",
    category: "grammar",
    severity: 2,
    confidence: 0.9,
    explanation: "见面/结婚/聊天 can't take an object. Say 跟你见面; 帮忙 becomes 帮你.",
    example_zh: "我想跟你见面。",
    fix: (t) =>
      replaceFirst(t, /(见面|帮忙|结婚|聊天|生气)(你们|他们|她们|我们|你|他|她|我)/u, (m) => {
        if (/^[就才再也都时的了]/u.test(t.slice(m.index + m[0].length))) return null; // 见面你就知道了
        const [, verb, obj] = m;
        if (verb === "帮忙") return `帮${obj}`;
        if (verb === "生气") return `生${obj}的气`;
        return `跟${obj}${verb}`;
      }),
  },
  {
    id: "bi_hen",
    category: "grammar",
    severity: 2,
    confidence: 0.9,
    explanation: "Comparisons with 比 can't use 很. Say 比他高, or 比他高多了 for 'much taller'.",
    example_zh: "我比他高多了。",
    fix: (t) =>
      replaceFirst(t, new RegExp(`比([^较如赛例方分起，。！？][^，。！？]{0,5}?)(很|非常|特别|真)([${HAN}]{1,3})`, "u"), (m) => `比${m[1]}${m[3]}`),
    natural: (c) => c.replace(/([。！？]?)$/u, "多了$1").replace(/多了多了/u, "多了"),
  },
  {
    id: "double_degree",
    category: "grammar",
    severity: 2,
    confidence: 0.9,
    explanation: "Use one degree word at a time: 非常好 or 很好, not 非常很好.",
    example_zh: "我非常喜欢这个城市。",
    // 很特别 ("very special") is an adjective, so 特别 is never the second word here.
    fix: (t) => replaceFirst(t, /(很|非常|太|特别|真)(很|非常)/u, (m) => (m[1] === m[2] ? null : m[1]!)),
  },
  {
    id: "dou_ye_position",
    category: "grammar",
    severity: 2,
    confidence: 0.85,
    explanation: "都 and 也 sit after the subject, right before the verb: 我们都喜欢.",
    example_zh: "我们都喜欢吃火锅。",
    fix: (t) => replaceFirst(t, new RegExp(`(^|[，。！？])(都|也)(${PRON})`, "u"), (m) => `${m[1]}${m[3]}${m[2]}`),
  },
  {
    id: "yidian_youdian",
    category: "grammar",
    severity: 2,
    confidence: 0.85,
    explanation: "Before an adjective, 'a bit' is 有点儿: 有点儿累. 一点儿 comes after: 便宜一点儿.",
    example_zh: "我今天有点儿累。",
    fix: (t) =>
      replaceFirst(t, new RegExp(`(一点儿|一点)(冷|热|累|贵|难|忙|饿|困|不舒服|远|紧张|担心|麻烦|奇怪)(?=[了啊吧呢，。！？,.!?]|$)`, "u"), (m) => {
        if (/(有|得|了|要|喝|吃|买)$/u.test(t.slice(0, m.index))) return null;
        return `有点儿${m[2]}`;
      }),
  },
  {
    id: "bu_past",
    category: "grammar",
    severity: 2,
    confidence: 0.75,
    explanation: "For something that didn't happen in the past, use 没: 昨天没去. 不 is for habits and intentions.",
    example_zh: "我昨天没去上班。",
    fix: (t) =>
      replaceFirst(t, /(昨天|前天|上周|上个星期|上个月|去年|刚才)([^，。！？]{0,4}?)不(去|来|吃|看|买|做|上班|上课|睡|喝|回家|参加)/u, (m) => {
        if (/(说|觉得|决定|想|告诉|打算|就|都)/u.test(m[2] ?? "")) return null;
        return `${m[1]}${m[2]}没${m[3]}`;
      }),
  },
  {
    id: "he_clauses",
    category: "grammar",
    severity: 2,
    confidence: 0.75,
    explanation: "和 joins nouns, not clauses. Link actions with 然后, 还 or 而且.",
    example_zh: "我去了超市，然后买了牛奶。",
    fix: (t) =>
      replaceFirst(t, new RegExp(`([${HAN}]{2,})[，,]和(${PRON})`, "u"), (m) => {
        // 和你在一起很开心 / 和他一样: a 和-phrase used as a noun phrase is fine.
        if (/^(在一起|一起|一样|的|聊天|见面|说话)/u.test(t.slice(m.index + m[0].length))) return null;
        return `${m[1]}，然后${m[2]}`;
      }),
  },
  {
    id: "ba_bare_verb",
    category: "grammar",
    severity: 2,
    confidence: 0.7,
    explanation: "A 把 sentence needs a result after the verb: 把书看完, 把饭吃了.",
    example_zh: "我把书看完了。",
    fix: (t) => replaceFirst(t, new RegExp(`把([^，。！？]{1,6}?)(看|吃|做|写|喝)${END}`, "u"), (m) => `把${m[1]}${m[2]}完了`),
  },
  {
    id: "yijing_le",
    category: "grammar",
    severity: 2,
    confidence: 0.7,
    explanation: "已经 (already) almost always needs 了 at the end: 我已经吃饭了.",
    example_zh: "我已经吃饭了。",
    fix: (t) => replaceFirst(t, new RegExp(`已经([^，。！？了过]{1,6})${END}`, "u"), (m) => (/(吗|呢|吧|的)$/u.test(m[1] ?? "") ? null : `已经${m[1]}了`)),
  },

  // -------------------------------------------------------------------------
  // Word choice
  // -------------------------------------------------------------------------
  {
    id: "interest",
    category: "word_choice",
    severity: 2,
    confidence: 0.85,
    explanation: "'Interested in X' is 对X感兴趣, with 对 before the topic.",
    example_zh: "我对中国历史很感兴趣。",
    fix: (t) =>
      replaceFirst(t, /有兴趣在([^，。！？]{1,8})/u, (m) => `对${m[1]}很感兴趣`) ??
      replaceFirst(t, new RegExp(`(很)?感兴趣([^的了吗呢吧啊，。！？][^，。！？]{1,7})${END}`, "u"), (m) => `对${m[2]}很感兴趣`),
  },
  {
    id: "hui_permission",
    category: "word_choice",
    severity: 2,
    confidence: 0.8,
    explanation: "Asking permission uses 可以 (or 能), not 会. 会 is for learned skills and predictions.",
    example_zh: "我可以进来吗？",
    fix: (t) => replaceFirst(t, /我会(进来|坐|用|抽烟|问|走|看|试)([^？?]{0,6})吗/u, (m) => `我可以${m[1]}${m[2]}吗`),
  },
  {
    id: "neng_weather",
    category: "word_choice",
    severity: 2,
    confidence: 0.85,
    explanation: "For predictions (will it rain?) use 会: 明天会下雨吗.",
    example_zh: "明天会下雨吗？",
    fix: (t) => replaceFirst(t, /(明天|今天|晚上|一会儿|下午|周末)([^，。]{0,3}?)能下(雨|雪)/u, (m) => `${m[1]}${m[2]}会下${m[3]}`),
  },
  {
    id: "zai_you",
    category: "word_choice",
    severity: 2,
    confidence: 0.8,
    explanation: "For a repeat that already happened use 又: 他又来了. 再 is for repeats still to come.",
    example_zh: "他昨天又来了。",
    fix: (t) => replaceFirst(t, /(昨天|上次|刚才|已经|今天)([^，。]{0,4}?)再(来|去|吃|说|迟到|喝)了/u, (m) => `${m[1]}${m[2]}又${m[3]}了`),
  },
  {
    id: "measure_word",
    category: "word_choice",
    severity: 2,
    confidence: 0.85,
    explanation: "This noun has its own measure word; 个 sounds like a beginner here.",
    example_zh: "我买了一本书。",
    fix: (t) =>
      replaceFirst(t, /(一|两|三|四|五|几|这|那|每|哪)个(书|车|衣服|鞋|票|纸|桌子|鱼|猫|裤子|伞|椅子|照片|信|咖啡|茶|啤酒)/u, (m) => {
        const mw: Record<string, string> = { 书: "本", 车: "辆", 衣服: "件", 鞋: "双", 票: "张", 纸: "张", 桌子: "张", 鱼: "条", 猫: "只", 裤子: "条", 伞: "把", 椅子: "把", 照片: "张", 信: "封", 咖啡: "杯", 茶: "杯", 啤酒: "瓶" };
        // 这个咖啡很好喝 = "this (kind of) coffee": 个 is fine with 这/那 + drinks.
        if (/[这那哪]/u.test(m[1]!) && /咖啡|茶|啤酒/u.test(m[2]!)) return null;
        return `${m[1]}${mw[m[2]!]}${m[2]}`;
      }),
  },
  {
    id: "measure_word_soft",
    category: "word_choice",
    severity: 3,
    confidence: 0.65,
    explanation: "个 works in speech, but the specific measure word sounds more precise and educated.",
    example_zh: "我昨天看了一部电影。",
    fix: (t) =>
      replaceFirst(t, /(一|两|几)个(电影|电脑|房子|歌)/u, (m) => {
        const mw: Record<string, string> = { 电影: "部", 电脑: "台", 房子: "套", 歌: "首" };
        return `${m[1]}${mw[m[2]!]}${m[2]}`;
      }),
  },
  {
    id: "keyi_skill",
    category: "word_choice",
    severity: 3,
    confidence: 0.65,
    explanation: "For a skill you learned, 会 is the natural choice: 我会说中文.",
    example_zh: "我会说一点儿中文。",
    fix: swap(/我可以(说|讲)(中文|汉语|英语|英文|法语|日语)/u, "我会$1$2"),
  },

  // -------------------------------------------------------------------------
  // Transcribed tone slips: the recogniser heard the word his tones produced.
  // Severity 1 because the meaning changes (buy → sell, ask → kiss).
  // -------------------------------------------------------------------------
  { id: "tone_wen", category: "tone", severity: 1, confidence: 0.95, sound: "wen4_wen3", explanation: "Tone slip: 吻 wěn (kiss) vs 问 wèn (ask). Make it a sharp falling fourth tone.", example_zh: "我可以问你一个问题吗？", fix: swap(/吻(你|您)?(一个)?问题/u, "问$1$2问题") },
  { id: "tone_qingwen", category: "tone", severity: 1, confidence: 0.95, sound: "wen4_wen3", explanation: "Tone slip: 请吻 = 'please kiss'. 请问 qǐngwèn ends on a falling fourth tone.", example_zh: "请问，地铁站在哪儿？", fix: swap(/请吻/u, "请问") },
  { id: "tone_mai", category: "tone", severity: 1, confidence: 0.75, sound: "mai3_mai4", explanation: "Tone slip: 卖 mài (sell) vs 买 mǎi (buy). Buying dips low: third tone.", example_zh: "我想买一杯咖啡。", fix: swap(/(想|要|去|帮我)卖(一杯|一个|一点儿?|点儿?|两杯)?(咖啡|水|茶|奶茶|东西|菜|票|吃的|喝的)/u, "$1买$2$3") },
  { id: "tone_maidan", category: "tone", severity: 1, confidence: 0.9, sound: "mai3_mai4", explanation: "Tone slip: the bill is 买单 mǎidān, with a low third tone on 买.", example_zh: "服务员，买单！", fix: swap(/卖单/u, "买单") },
  { id: "tone_tang", category: "tone", severity: 1, confidence: 0.9, sound: "tang1_tang2", explanation: "Tone slip: 汤 tāng (soup) vs 糖 táng (sugar). Sugar rises: second tone.", example_zh: "咖啡里要放糖吗？", fix: swap(/(咖啡|茶|奶茶)(里)?(要)?(放|加)(点儿?|一点儿?)?汤/u, "$1$2$3$4$5糖") },
  { id: "tone_beizi", category: "tone", severity: 1, confidence: 0.9, sound: "bei4_bei1", explanation: "Tone slip: 被子 is a quilt. 'A lifetime' is 一辈子 yíbèizi.", example_zh: "我爱你一辈子。", fix: swap(/一被子/u, "一辈子") },
  { id: "tone_xiongmao", category: "tone", severity: 1, confidence: 0.85, sound: "xiong2_xiong1", explanation: "Tone slip: 胸毛 xiōngmáo is chest hair; panda is 熊猫 xióngmāo.", example_zh: "我们去看熊猫吧。", fix: swap(/(看|喜欢|拍)胸毛/u, "$1熊猫") },
  { id: "tone_shuijiao", category: "tone", severity: 1, confidence: 0.9, sound: "shui3jiao3", explanation: "Tone slip: 睡觉 shuìjiào is sleep; dumplings are 水饺 shuǐjiǎo, two third tones.", example_zh: "我想吃一碗水饺。", fix: swap(/吃(一碗|一盘|点儿)?睡觉/u, "吃$1水饺") },
  { id: "tone_xizao", category: "tone", severity: 1, confidence: 0.9, sound: "zao3", explanation: "Tone slip: 洗澡 xǐzǎo (shower). Keep both syllables low third tones.", example_zh: "我先去洗澡了。", fix: swap(/洗早/u, "洗澡") },
  { id: "tone_shanghai", category: "tone", severity: 1, confidence: 0.85, sound: "shang4hai3", explanation: "Tone slip: 伤害 is 'harm'. 上海 Shànghǎi starts with a falling fourth tone.", example_zh: "我下个月去上海。", fix: swap(/去伤害/u, "去上海") },
  { id: "tone_beijing", category: "tone", severity: 1, confidence: 0.85, sound: "bei3jing1", explanation: "Tone slip: 背景 is 'background'. 北京 Běijīng: low third, then high flat first.", example_zh: "我想去北京看看。", fix: swap(/去背景/u, "去北京") },
  { id: "tone_baozi", category: "tone", severity: 1, confidence: 0.85, sound: "bao1_bao4", explanation: "Tone slip: 豹子 is a leopard; buns are 包子 bāozi, high flat first tone.", example_zh: "早上我吃了两个包子。", fix: swap(/吃(了)?(一个|两个|几个)?豹子/u, "吃$1$2包子") },

  // -------------------------------------------------------------------------
  // Complexity upgrades (severity 3): correct sentences with a B2 version.
  // -------------------------------------------------------------------------
  {
    id: "yinwei_suoyi",
    category: "complexity",
    severity: 3,
    confidence: 0.7,
    pattern_id: "zhisuoyishiyinwei",
    explanation: "因为…所以… is correct but heavy. Natives often drop 所以, or flip it: 之所以…是因为….",
    example_zh: "我之所以学中文，是因为想跟她家人聊天。",
    fix: (t) => (/因为[^，,]+[，,]\s*所以/u.test(t) ? t.replace(/[，,]\s*所以/u, "，") : null),
    advanced: (t) => {
      const m = /^(.*?)因为([^，,]+)[，,]\s*所以(.+?)([。！？!?]?)$/u.exec(t);
      if (!m) return undefined;
      const [, lead = "", reason = "", result = ""] = m;
      const subj = new RegExp(`^(${PRON})`, "u").exec(result)?.[1] ?? "";
      return `${lead}${subj}之所以${result.slice(subj.length)}，是因为${reason}。`;
    },
  },
  {
    id: "suiran_danshi",
    category: "complexity",
    severity: 3,
    confidence: 0.65,
    pattern_id: "jinguanhaishi",
    explanation: "虽然…但是… is fine. 尽管…还是… sounds more mature and is a B2 target.",
    example_zh: "尽管很累，我还是很开心。",
    fix: (t) => (/虽然[^，,]+[，,]\s*但是/u.test(t) ? t.replace(/[，,]\s*但是/u, "，但") : null),
    advanced: (t) => {
      const m = /^(.*?)虽然([^，,]+)[，,]\s*但是(.+?)([。！？!?]?)$/u.exec(t);
      if (!m) return undefined;
      const [, lead = "", a = "", b = ""] = m;
      const subj = new RegExp(`^(${PRON})`, "u").exec(b)?.[1] ?? "";
      const rest = b.slice(subj.length).replace(/^很/u, "还是很").replace(/^(?!还是)/u, "还是");
      return `${lead}尽管${a}，${subj}${rest}。`;
    },
  },
  {
    id: "juede_repeat",
    category: "complexity",
    severity: 3,
    confidence: 0.6,
    pattern_id: "zaikanlai",
    explanation: "Two 我觉得 in one turn. Vary it: 在我看来, 说实话 or 我的意思是.",
    example_zh: "在我看来，这个方案挺靠谱的。",
    fix: (t) => ((t.match(/我觉得/gu) ?? []).length >= 2 ? t.replace("我觉得", "在我看来，").replace(/，，/u, "，") : null),
  },
];

// ---------------------------------------------------------------------------
// Register lens (spec 6.8): cutesy / feminine-coded forms → register notes.
// ---------------------------------------------------------------------------

type RegisterRule = { re: RegExp; to: string; note: string; natural?: string };

const REGISTER_RULES: RegisterRule[] = [
  { re: /(^|[，。！？,!?~～]|可是|但是|哼)人家(不|才|就|想|要|好|也|很|都不)/u, to: "$1我$2", note: "人家 for 'me' is coy (撒娇). Just say 我." },
  { re: /么么哒/u, to: "", note: "么么哒 is online kiss-kiss talk. With a partner it's cute; elsewhere drop it.", natural: "晚安，早点睡。" },
  { re: /(好|萌萌|爱你)哒/u, to: "$1的", note: "哒 is a cute online particle. 好的 or 行 sounds grounded." },
  { re: /嗯嗯/u, to: "嗯", note: "Doubled 嗯嗯 sounds soft. A single 嗯 or 对 is the relaxed male back-channel." },
  { re: /啦[~～]+|啦{2,}/u, to: "了", note: "A dragged 啦~ sounds cutesy. Keep it short or use 了." },
  { re: /(饭饭|觉觉|澡澡|水水|肉肉|果果)/u, to: "§", note: "Doubled nouns like 吃饭饭 are baby talk. Say 吃饭." },
  { re: /宝宝(?=不开心|生气|饿|要|想|累)/u, to: "我", note: "Calling yourself 宝宝 is cutesy. Say 我." },
  { re: /好滴|好嘞[~～]+/u, to: "行", note: "好滴 / 好嘞~ is cutesy okie-dokie. 行 or 没问题 is the grounded version." },
  { re: /讨厌[~～]+/u, to: "别闹", note: "讨厌~ is flirty 撒娇. Teasing back with 别闹 sounds more natural for you." },
];

function registerItems(text: string): FeedbackItem[] {
  const out: FeedbackItem[] = [];
  for (const r of REGISTER_RULES) {
    if (!r.re.test(text)) continue;
    const corrected = r.to === "§" ? text.replace(r.re, (m) => m.slice(0, m.length / 2)) : text.replace(r.re, r.to).replace(/^[，,\s]+/u, "");
    out.push(item({ category: "register", severity: 3, confidence: 0.85, original: text, corrected: corrected || text, natural: r.natural ?? corrected, explanation_en: `${REGISTER_PREFIX} ${r.note}` }));
  }
  // 呀 after every sentence: one is fine, three in a turn is a habit.
  if ((text.match(/呀/gu) ?? []).length >= 2) {
    const corrected = text.replace(/呀/gu, "啊");
    out.push(item({ category: "register", severity: 3, confidence: 0.7, original: text, corrected, natural: corrected, explanation_en: `${REGISTER_PREFIX} 呀 on every sentence sounds soft. Mix in 啊 or drop the particle.` }));
  }
  return out;
}

function item(p: Omit<FeedbackItem, "acceptable_variants"> & { acceptable_variants?: string[] }): FeedbackItem {
  return { acceptable_variants: [], ...p };
}

/** Run every detector over one utterance. Unranked and uncapped: the engine's rules do that. */
export function detectErrors(text: string): FeedbackItem[] {
  const t = text.trim();
  if (!t) return [];
  const out: FeedbackItem[] = [];
  for (const d of DETECTORS) {
    let corrected: string | null = null;
    try { corrected = d.fix(t); } catch { corrected = null; }
    if (!corrected || corrected === t) continue;
    out.push(item({
      category: d.category,
      severity: d.severity,
      confidence: d.confidence,
      original: t,
      corrected,
      natural: d.natural ? d.natural(corrected) : corrected,
      advanced: d.advanced?.(t),
      explanation_en: d.explanation,
      example_zh: d.example_zh,
      pattern_id: d.pattern_id,
      sound: d.sound,
    }));
  }
  out.push(...registerItems(t));
  return out;
}

/** Apply fixes one at a time (each detector fixes the whole utterance) to get a clean version. */
export function fixAll(text: string, rounds = 4): string {
  let t = text.trim();
  for (let i = 0; i < rounds; i++) {
    const errs = detectErrors(t).filter((x) => x.severity <= 2 || x.category === "register");
    const first = errs[0];
    if (!first) break;
    t = first.corrected;
  }
  return t;
}

/** Character similarity 0..1 (Levenshtein over code points). */
export function similarity(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  if (x.length === 0 && y.length === 0) return 1;
  const prev = new Array<number>(y.length + 1);
  for (let j = 0; j <= y.length; j++) prev[j] = j;
  for (let i = 1; i <= x.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (x[i - 1] === y[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[y.length]! / Math.max(x.length, y.length);
}

// ---------------------------------------------------------------------------
// Praise, recasts and the register meter
// ---------------------------------------------------------------------------

const MEASURE_OK = /(一|两|三|几|这|那)(本|辆|件|张|双|条|只|杯|瓶|部|首|台|套|封|把|碗|顿)/u;

/** One specific observation about what he did right (spec: never a bare "Good job"). */
export function specificPraise(text: string, hasErrors = false): string {
  const t = text.trim();
  const pats = structuresUsed(t);
  const p = pats[0] ? getPattern(pats[0]) : undefined;
  if (p) return `Nice use of ${p.pattern}: ${shortMeaning(p.meaning_en)}`;
  const adds = registerAddsUsed(t);
  if (adds[0]) return `${adds[0]} gives this a relaxed, grounded tone: exactly the male register you're after.`;
  if (/您/u.test(t)) return "Good switch to 您: exactly right with elders and new business contacts.";
  const mw = MEASURE_OK.exec(t);
  if (mw) return `Good call on the measure word ${mw[2]} in 「${mw[0]}」 instead of defaulting to 个.`;
  const de = /([\p{Script=Han}])得(很|非常|太|特别|挺|真)/u.exec(t);
  if (de) return `Correct 得 complement in 「${de[0]}」: verb + 得 + how it was done.`;
  const han = [...t].filter((c) => /\p{Script=Han}/u.test(c)).length;
  if (han >= 14) return `You held a ${han}-character sentence together in one go: 「${t.slice(0, 14)}…」.`;
  const quote = `「${t.slice(0, 12)}${t.length > 12 ? "…" : ""}」`;
  return hasErrors
    ? `The frame of ${quote} is right and the meaning comes through; fix the flagged piece and it sounds native.`
    : `${quote} gets the message across clearly; a native would understand it first time.`;
}

function shortMeaning(m: string): string {
  const first = m.split(/[—;:.]/u)[0]?.trim() ?? m;
  return `${first.charAt(0).toLowerCase()}${first.slice(1)}.`.slice(0, 120);
}

/** Swap speaker perspective (我↔你) so a character can echo his line back. */
function swapPerspective(t: string): string {
  return t
    .replace(/我们/gu, "\u0001").replace(/你们/gu, "\u0002").replace(/我/gu, "\u0003").replace(/你/gu, "我")
    .replace(/\u0003/gu, "你").replace(/\u0001/gu, "你们").replace(/\u0002/gu, "我们");
}

/** In-character recast: the other person naturally echoes the corrected form. */
export function mockRecast(text: string): string | undefined {
  const fixed = fixAll(text);
  if (fixed === text.trim()) return undefined;
  const core = fixed.replace(/[。！!.~～]+$/u, "");
  if (/[？?]$/u.test(core)) return `你是想问「${core.replace(/[？?]$/u, "")}」吧？`;
  const echoed = swapPerspective(core);
  // Don't stack particles (见面吧啊): only add 啊 when the line has no final particle.
  return /[吧嘛啊呢了呀]$/u.test(echoed) ? `哦，${echoed}。` : `哦，${echoed}啊。`;
}

const FORMAL = /您|请问|贵|幸会|关照|麻烦您|不好意思|劳驾|恕/gu;
const CASUAL = /哥们儿?|兄弟|靠|牛|搞定|没毛病|呗|啥|咱|得了|拉倒|贼|整/gu;
const CUTESY = /人家|啦[~～]|哒|嗯嗯|饭饭|觉觉|澡澡|水水|么么|宝宝|好滴|讨厌[~～]|呀/gu;

const clamp = (n: number) => Math.max(-1, Math.min(1, Math.round(n * 100) / 100));

/** Two-axis register meter (formal↔casual, neutral↔cutesy) over one or more utterances. */
export function registerMeter(texts: string[]): RegisterMeter {
  const all = texts.join("\n");
  const formal = (all.match(FORMAL) ?? []).length;
  const casual = (all.match(CASUAL) ?? []).length;
  const cute = (all.match(CUTESY) ?? []).length;
  const adds = registerAddsUsed(all).length;
  const n = Math.max(1, texts.length);
  const notes: string[] = [];
  if (cute > 0) notes.push(`Cutesy markers: ${[...new Set(all.match(CUTESY) ?? [])].join("、")}`);
  if (adds > 0) notes.push(`Male-register fillers used: ${registerAddsUsed(all).join("、")}`);
  if (formal > 0) notes.push("Polite forms present (您 / 请问): good with elders.");
  return {
    formality: clamp((formal * 0.5 - casual * 0.35) / Math.sqrt(n)),
    softness: clamp((cute * 0.45 - adds * 0.25) / Math.sqrt(n)),
    notes,
  };
}
