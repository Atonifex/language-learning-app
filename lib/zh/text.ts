/**
 * Chinese text utilities that run in the browser and on the server with no network:
 * word segmentation (Intl.Segmenter), pinyin with tone marks or numbers (pinyin-pro),
 * per-syllable tone info for the pitch tuner and tone games, and the known-word ratio
 * the story validator uses to keep input 85-95% comprehensible.
 */
import { pinyin } from "pinyin-pro";

const HAN = /\p{Script=Han}/u;

export function isHan(ch: string): boolean {
  return HAN.test(ch);
}

export function hasHan(text: string): boolean {
  return HAN.test(text);
}

export type Segment = { text: string; isWord: boolean };

let segmenter: Intl.Segmenter | null = null;

/** Split Chinese text into words. Punctuation and spaces come back with isWord=false. */
export function segment(text: string): Segment[] {
  segmenter ??= new Intl.Segmenter("zh", { granularity: "word" });
  return [...segmenter.segment(text)].map((s) => ({ text: s.segment, isWord: Boolean(s.isWordLike) && hasHan(s.segment) }));
}

export type Reading = { char: string; isZh: boolean; pinyin: string; tone: 0 | 1 | 2 | 3 | 4 };

/** Drop the tone mark but keep ü ("zǐ" → "zi"). */
function toneless(marks: string): string {
  return marks.normalize("NFD").replace(/[\u0300\u0301\u0304\u030C]/g, "").normalize("NFC");
}

// 得 is dé only inside these words (得到, 得出, 获得 …); after a verb or adjective it is
// the complement marker "de" (跑得快, 说得对); after a subject or adverb it is the
// modal "děi" (我得走了).
const DE2_NEXT = new Set([..."到出知罪分奖益意失逞体力当胜手病空"]);
const DE2_PREV = new Set([..."获取赢值难懂记晓觉所心免舍不"]);
const DEI_PREV = new Set([..."我你他她它们就还也都只总可先又才必非真"]);
// Words where 子 keeps its full third tone; everywhere else a word-final 子 is the
// neutral noun suffix (饺子, 孩子, 桌子).
const ZI3_WORDS = new Set(["孔子", "孟子", "庄子", "老子", "男子", "女子", "君子", "电子", "原子", "分子", "粒子", "量子", "因子", "王子", "太子", "天子", "弟子", "孝子", "游子", "学子", "赤子", "才子", "瓜子", "莲子", "棋子", "鱼子", "卵子", "精子", "质子", "中子", "离子", "妻子", "母子", "父子", "独生子"]);

/**
 * Per-character readings IN CONTEXT, with fixes where pinyin-pro is systematically
 * wrong for learners. Every pinyin display and the tone grader read from here.
 * - The whole text is converted at once: a standalone 了 is the particle "le", not
 *   "liǎo", and 一/不 sandhi applies.
 * - 得: dé / de / děi by context (pinyin-pro always says dé).
 * - Word-final 子 is neutral (pinyin-pro says jiǎo zǐ for 饺子), except real 子 words.
 */
export function readings(text: string): Reading[] {
  const raw = pinyin(text, { type: "all" });
  const out: Reading[] = raw.map((r) => ({
    char: r.origin,
    isZh: r.isZh,
    pinyin: r.isZh ? r.pinyin : r.origin,
    tone: (r.isZh && r.num >= 0 && r.num <= 4 ? r.num : 0) as Reading["tone"],
  }));
  for (let i = 0; i < out.length; i++) {
    if (out[i]!.char !== "得") continue;
    const prev = out[i - 1]?.char ?? "";
    const next = out[i + 1]?.char ?? "";
    if (DE2_NEXT.has(next) || DE2_PREV.has(prev) || !isHan(prev)) continue; // dé
    if (DEI_PREV.has(prev)) out[i] = { ...out[i]!, pinyin: "děi", tone: 3 };
    else out[i] = { ...out[i]!, pinyin: "de", tone: 0 };
  }
  let at = 0;
  for (const seg of segment(text)) {
    const n = [...seg.text].length;
    const last = out[at + n - 1];
    if (seg.isWord && n >= 2 && last?.char === "子" && !ZI3_WORDS.has(seg.text) && ![...ZI3_WORDS].some((w) => seg.text.endsWith(w))) {
      out[at + n - 1] = { ...last, pinyin: toneless(last.pinyin), tone: 0 };
    }
    at += n;
  }
  return out;
}

/**
 * Segments plus pinyin read in context (see `readings`): each segment takes its
 * characters' readings from the whole-sentence conversion.
 */
export function segmentWithPinyin(text: string): (Segment & { pinyin: string })[] {
  const read = readings(text);
  let i = 0;
  return segment(text).map((s) => {
    const n = [...s.text].length;
    const part = read.slice(i, i + n);
    i += n;
    const py = part.filter((r) => r.isZh).map((r) => r.pinyin).join(" ");
    return { ...s, pinyin: py || s.text };
  });
}

/** Unique Chinese words in a text (for known-word ratios and tap-to-define). */
export function words(text: string): string[] {
  return segment(text).filter((s) => s.isWord).map((s) => s.text);
}

/** Pinyin with tone marks, space-separated per syllable ("nǐ hǎo"). Applies 一/不 sandhi. */
export function toPinyin(text: string): string {
  // One token per Han syllable; runs of other characters (Latin, digits, punctuation)
  // stay together as one token, the way pinyin-pro's nonZh "consecutive" mode did.
  const tokens: string[] = [];
  let run = "";
  for (const r of readings(text)) {
    if (r.isZh) {
      if (run) { tokens.push(run); run = ""; }
      tokens.push(r.pinyin);
    } else if (/\s/.test(r.char)) {
      if (run) { tokens.push(run); run = ""; }
    } else run += r.char;
  }
  if (run) tokens.push(run);
  return tokens.join(" ").replace(/\s+([，。？！、,.?!])/g, "$1");
}

export type Syllable = { char: string; pinyin: string; tone: 0 | 1 | 2 | 3 | 4 };

/**
 * One entry per Han character with its pinyin and tone number (0 = neutral).
 * The tone here is the *citation* tone after 一/不 sandhi; third-tone sandhi
 * (3+3 → 2+3) and half-third tones are handled by `surfaceTones`.
 */
export function syllables(text: string): Syllable[] {
  // Read in context with the learner fixes (得, word-final 子), keeping Han only.
  return readings(text).filter((r) => r.isZh && isHan(r.char)).map((r) => ({ char: r.char, pinyin: r.pinyin, tone: r.tone }));
}

export type SurfaceTone = "1" | "2" | "3" | "half3" | "4" | "0";

/**
 * The tones a native speaker actually produces, which is what the pitch tuner draws:
 * - 3 + 3 → 2 + 3 (third-tone sandhi, applied right-to-left within a run)
 * - 3 before any non-3 tone → half third (low, no rise)
 * - final 3 before a pause → full 3 (often still half in fast speech; we show full)
 */
export function surfaceTones(syls: Syllable[]): SurfaceTone[] {
  const out: SurfaceTone[] = syls.map((s) => String(s.tone) as SurfaceTone);
  for (let i = 0; i < syls.length - 1; i++) {
    if (syls[i]!.tone === 3 && syls[i + 1]!.tone === 3) out[i] = "2";
  }
  for (let i = 0; i < syls.length - 1; i++) {
    if (out[i] === "3" && syls[i + 1]!.tone !== 3) out[i] = "half3";
  }
  return out;
}

/**
 * Share of word tokens the learner knows, 0..1. Single characters inside a known
 * longer word count as known; unknown words that are all known characters count as
 * half-known (they are often guessable, e.g. 火车站).
 */
export function knownRatio(text: string, known: ReadonlySet<string>): number {
  const ws = words(text);
  if (ws.length === 0) return 1;
  let score = 0;
  for (const w of ws) {
    if (known.has(w)) score += 1;
    else if (w.length > 1 && [...w].every((c) => known.has(c))) score += 0.5;
  }
  return score / ws.length;
}

/** Words in the text that are not in the known set (for pre-teaching and tap-to-define). */
export function unknownWords(text: string, known: ReadonlySet<string>): string[] {
  return [...new Set(words(text).filter((w) => !known.has(w)))];
}

/** Normalise for comparison: drop punctuation and whitespace, unify full/half width. */
export function normalizeZh(text: string): string {
  return text.normalize("NFKC").replace(/[\s\p{P}]/gu, "");
}

/** Convert numbered pinyin ("ni3 hao3") to tone marks ("nǐ hǎo"), used by the Pleco parser. */
export function numberedToMarks(numbered: string): string {
  const marks: Record<string, string[]> = {
    a: ["ā", "á", "ǎ", "à"], e: ["ē", "é", "ě", "è"], i: ["ī", "í", "ǐ", "ì"],
    o: ["ō", "ó", "ǒ", "ò"], u: ["ū", "ú", "ǔ", "ù"], ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
  };
  return numbered
    .replace(/u:|v/g, "ü")
    .replace(/([a-zü]+)([1-5])/gi, (_m, syl: string, toneStr: string) => {
      const tone = Number(toneStr);
      if (tone === 5) return syl;
      const lower = syl.toLowerCase();
      // Standard placement rule: a/e take the mark; in "ou" the o does; else the last vowel.
      let idx = lower.search(/[ae]/);
      if (idx < 0) idx = lower.indexOf("ou");
      if (idx < 0) {
        for (let i = lower.length - 1; i >= 0; i--) if ("iouü".includes(lower[i]!)) { idx = i; break; }
      }
      if (idx < 0) return syl;
      const v = lower[idx]!;
      const rep = marks[v]?.[tone - 1];
      if (!rep) return syl;
      const out = syl.slice(0, idx) + (syl[idx] === v ? rep : rep.toUpperCase()) + syl.slice(idx + 1);
      return out;
    });
}
