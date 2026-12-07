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

/**
 * Segments plus pinyin read IN CONTEXT. Converting each word on its own loses the
 * sentence: a standalone 了 becomes "liǎo" (the reading in 了解) instead of the particle
 * "le", and 一/不 sandhi disappears. So the whole text is converted once, character by
 * character, and each segment takes its characters' readings.
 */
export function segmentWithPinyin(text: string): (Segment & { pinyin: string })[] {
  const chars = [...text];
  const read = pinyin(text, { type: "all" }); // one entry per character, aligned with `chars`
  let i = 0;
  return segment(text).map((s) => {
    const n = [...s.text].length;
    const py = read.slice(i, i + n).filter((r) => r.isZh).map((r) => r.pinyin).join(" ");
    i += n;
    return { ...s, pinyin: py || chars.slice(i - n, i).join("") };
  });
}

/** Unique Chinese words in a text (for known-word ratios and tap-to-define). */
export function words(text: string): string[] {
  return segment(text).filter((s) => s.isWord).map((s) => s.text);
}

/** Pinyin with tone marks, space-separated per syllable ("nǐ hǎo"). Applies 一/不 sandhi. */
export function toPinyin(text: string): string {
  return pinyin(text, { type: "array", nonZh: "consecutive" }).join(" ").replace(/\s+([，。？！、,.?!])/g, "$1");
}

export type Syllable = { char: string; pinyin: string; tone: 0 | 1 | 2 | 3 | 4 };

/**
 * One entry per Han character with its pinyin and tone number (0 = neutral).
 * The tone here is the *citation* tone after 一/不 sandhi; third-tone sandhi
 * (3+3 → 2+3) and half-third tones are handled by `surfaceTones`.
 */
export function syllables(text: string): Syllable[] {
  const chars = [...text].filter(isHan);
  if (chars.length === 0) return [];
  const marks = pinyin(chars.join(""), { type: "array" });
  const nums = pinyin(chars.join(""), { type: "array", toneType: "num" });
  return chars.map((char, i) => {
    const n = Number((nums[i] ?? "").slice(-1));
    const tone = (Number.isFinite(n) && n >= 0 && n <= 4 ? n : 0) as Syllable["tone"];
    return { char, pinyin: marks[i] ?? "", tone };
  });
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
