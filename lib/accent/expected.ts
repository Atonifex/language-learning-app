/**
 * Expected syllables (character, pinyin, citation tone, surface tone) for a drill item
 * or any sentence.
 *
 * Why not just pinyin-pro? Its dictionary reading is sometimes not the one the drill
 * is about: 东西 comes back as dōngxī (east-west) when the drill wants dōngxi (thing),
 * 地道 as dìdào (tunnel) instead of dìdao (authentic). Drill items carry hand-checked
 * pinyin, so when it is given we align it to the characters and take its tones. The
 * 一/不 drill is the exception: its pinyin shows citation tones on purpose (yī, bù), and
 * the point of the drill is the changed tone, which pinyin-pro already applies.
 */
import { pinyin as pinyinPro } from "pinyin-pro";
import { isHan, surfaceTones, syllables, type Syllable } from "@/lib/zh/text";
import type { ExpectedSyllable } from "./tones";

const MARKS: Record<string, [string, number]> = {};
for (const [base, list] of Object.entries({ a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", ü: "ǖǘǚǜ" })) {
  [...list].forEach((ch, idx) => { MARKS[ch] = [base, idx + 1]; });
}

/** Strip tone marks from pinyin, returning the plain letters and per-letter tones. */
function decompose(py: string): { letters: string; tones: number[] } {
  let letters = "";
  const tones: number[] = [];
  for (const ch of py.toLowerCase()) {
    const m = MARKS[ch];
    if (m) { letters += m[0]; tones.push(m[1]); continue; }
    if (/[a-zü]/.test(ch)) { letters += ch; tones.push(0); }
    // spaces, apostrophes, punctuation are dropped
  }
  return { letters, tones };
}

/**
 * Align hand-written pinyin ("dōngxi", "nǐ kàn", "Měiguó") to characters by walking
 * pinyin-pro's toneless syllables through the letter string. Returns null if the
 * letters don't line up (then we trust pinyin-pro).
 */
export function tonesFromPinyin(chars: string[], py: string): { pinyin: string[]; tones: Syllable["tone"][] } | null {
  const bases = pinyinPro(chars.join(""), { type: "array", toneType: "none" }).map((b) => b.replace(/v/g, "ü"));
  const { letters, tones } = decompose(py.normalize("NFC"));
  const marked = py.normalize("NFC").replace(/[^\p{L}]/gu, "").toLowerCase();
  if (bases.length !== chars.length) return null;
  let pos = 0;
  const outTones: Syllable["tone"][] = [];
  const outPy: string[] = [];
  for (const b of bases) {
    if (letters.slice(pos, pos + b.length) !== b) return null;
    const t = tones.slice(pos, pos + b.length).find((x) => x > 0) ?? 0;
    outTones.push(t as Syllable["tone"]);
    outPy.push([...marked].slice(pos, pos + b.length).join(""));
    pos += b.length;
  }
  if (pos !== letters.length) return null;
  return { pinyin: outPy, tones: outTones };
}

/**
 * Expected syllables for a text. `itemPinyin` = authored pinyin (drills); `useSandhiFromLib`
 * = take tones from pinyin-pro (一/不 changes and light 一/不 in 看一看, 去不去).
 */
export function expectedSyllables(zh: string, itemPinyin?: string, opts: { useSandhiFromLib?: boolean } = {}): ExpectedSyllable[] {
  const lib = syllables(zh);
  let syls: Syllable[] = lib;
  if (itemPinyin && !opts.useSandhiFromLib) {
    const chars = [...zh].filter(isHan);
    const aligned = tonesFromPinyin(chars, itemPinyin);
    if (aligned) syls = chars.map((char, i) => ({ char, pinyin: aligned.pinyin[i] ?? lib[i]?.pinyin ?? "", tone: aligned.tones[i] ?? 0 }));
  }
  const surface = surfaceTones(syls);
  return syls.map((s, i) => ({ char: s.char, pinyin: s.pinyin, tone: s.tone, surface: surface[i]! }));
}

/** Short label for a surface tone, shown under each syllable in the tuner. */
export function surfaceLabel(s: ExpectedSyllable["surface"]): string {
  return s === "half3" ? "½3" : s === "0" ? "light" : s;
}
