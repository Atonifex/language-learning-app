/**
 * Pure scoring and parsing logic for the mini-games, kept out of the components so it
 * is unit-tested (components/games/logic.test.ts): tone targets, menu matching,
 * Chinese number parsing for Haggle, the vendor's counter-offers, direction keywords,
 * accent explanations and speech-content checks.
 */
import { pinyin } from "pinyin-pro";
import { normalizeZh, syllables, surfaceTones, type Syllable } from "@/lib/zh/text";

// ---- Tone Sniper -----------------------------------------------------------------
const MARK_TONE: Record<string, 1 | 2 | 3 | 4> = { ā: 1, ē: 1, ī: 1, ō: 1, ū: 1, ǖ: 1, á: 2, é: 2, í: 2, ó: 2, ú: 2, ǘ: 2, ǎ: 3, ě: 3, ǐ: 3, ǒ: 3, ǔ: 3, ǚ: 3, à: 4, è: 4, ì: 4, ò: 4, ù: 4, ǜ: 4 };

export function toneOfMarked(py: string): Syllable["tone"] {
  for (const ch of py) if (MARK_TONE[ch]) return MARK_TONE[ch]!;
  return 0;
}

/** Citation tones per character, with authored overrides (车 in chess is jū). */
export function toneTargets(word: string, readings: Record<string, string> = {}): Syllable[] {
  return syllables(word).map((s) => (readings[s.char] ? { ...s, pinyin: readings[s.char]!, tone: toneOfMarked(readings[s.char]!) } : s));
}

/** One-line why for a tone answer, mentioning sandhi when the spoken tone differs. */
export function toneWhy(word: string, syls: Syllable[]): string {
  const surface = surfaceTones(syls);
  const marks = syls.map((s) => s.pinyin).join(" ");
  const sandhi = syls.some((s, i) => s.tone === 3 && surface[i] === "2");
  const half = surface.includes("half3");
  return `${word} = ${marks}.${sandhi ? " Two third tones in a row: the first is said as a rising tone." : ""}${half ? " The third tone before another tone is a low 'half third': drop and stay low." : ""}`;
}

// ---- Menu Rush -------------------------------------------------------------------
/** "豆浆（不加糖）" → { base: "豆浆", qual: "不加糖" }. */
export function splitDish(d: string): { base: string; qual?: string } {
  const m = d.match(/^(.+?)[（(](.+)[）)]$/);
  return m ? { base: m[1]!.trim(), qual: m[2]!.trim() } : { base: d.trim() };
}

/** Index of the dish an order line asks for (best match), or -1. */
export function matchDish(order: string, dishes: readonly string[]): number {
  let best = -1;
  let bestScore = 0;
  dishes.forEach((d, i) => {
    const { base, qual } = splitDish(d);
    if (!order.includes(base)) return;
    let score = base.length;
    if (qual) {
      if (!order.includes(qual)) return; // a qualified dish only matches when the qualifier is said
      score += qual.length * 2;
    }
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

// ---- Haggle: Chinese numbers -----------------------------------------------------
const DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

function parseSmall(s: string): number | null {
  // Handles 二十五, 十五, 三百五(十), 两千
  let total = 0;
  let cur = 0;
  let lastUnit = 1;
  let seen = false;
  for (const ch of s) {
    if (ch === "零" || ch === "〇") { lastUnit = 1; continue; } // 三百零五: no scaling after 零
    if (ch in DIGIT) { cur = DIGIT[ch]!; seen = true; }
    else if (ch in UNIT) { total += (cur || 1) * UNIT[ch]!; lastUnit = UNIT[ch]!; cur = 0; seen = true; }
    else return null;
  }
  if (!seen) return null;
  // 三百五 means 350: a trailing digit after a unit is one unit lower.
  if (cur && lastUnit >= 100 && !s.endsWith("十")) total += cur * (lastUnit / 10);
  else total += cur;
  return total;
}

/**
 * First price in a line: "二十块", "20", "十五块钱", "四亿二" (4.2亿), "4.5亿", "三百五".
 * With `unit` = "亿元"/"万" the result is in that unit (四亿二 → 4.2).
 */
export function parseZhNumber(text: string, unit?: string): number | null {
  const t = text.replace(/[,，]/g, "");
  const arabic = t.match(/(\d+(?:\.\d+)?)/);
  if (arabic) return Number(arabic[1]);
  const big = t.match(/([零〇一二两三四五六七八九十百千]+)(亿|万)([零〇一二两三四五六七八九])?/);
  if (big) {
    const whole = parseSmall(big[1]!);
    if (whole === null) return null;
    const tenth = big[3] ? DIGIT[big[3]]! / 10 : 0;
    const v = whole + tenth;
    if (unit && unit.startsWith(big[2]!)) return v;
    return v * (big[2] === "亿" ? 1e8 : 1e4);
  }
  const m = t.match(/[零〇一二两三四五六七八九十百千]+/);
  if (!m) return null;
  const v = parseSmall(m[0]);
  if (v === null) return null;
  const after = t.slice((m.index ?? 0) + m[0].length);
  // "五块五" = 5.5
  const jiao = after.match(/^[块元]([一二三四五六七八九])/);
  return jiao ? v + DIGIT[jiao[1]!]! / 10 : v;
}

const POLITE = /(老板|师傅|大哥|大姐|阿姨|麻烦|请|能不能|可以吗|行不行|便宜点|少一点|优惠|谢谢|您)/;
const REASON = /(因为|毕竟|买两个|多买|下次|常来|学生|生日|奶奶|朋友|介绍|诚心|老顾客|现金)/;

export type HaggleState = { price: number; round: number; floor: number; done: boolean; vendorLine: string; deal?: number; dir: "down" | "up"; anchor: number };

/**
 * Prices live in "buyer space": lower is better for Ivan. When he is the one selling
 * (direction "up", e.g. negotiating a gig fee upwards), prices are mirrored around the
 * opening number so the same vendor logic works; `shown()` mirrors them back.
 */
const mirror = (s: Pick<HaggleState, "dir" | "anchor">, p: number) => (s.dir === "up" ? 2 * s.anchor - p : p);
export function shown(s: Pick<HaggleState, "dir" | "anchor">, p: number): number {
  return Math.round(mirror(s, p) * 100) / 100;
}

export function haggleStart(start: number, target: number, dir: "down" | "up" = "down"): HaggleState {
  const t = dir === "up" ? 2 * start - target : target;
  // The vendor's secret floor sits a little past Ivan's target: a great haggler can beat it.
  const floor = Math.round((dir === "up" ? start - (start - t) * 1.1 : t * 0.9) * 100) / 100;
  return { price: start, round: 0, floor, done: false, vendorLine: "", dir, anchor: start };
}

/**
 * One round: Ivan's line (with or without a number). Politeness and a reason make
 * the vendor give more ground; lowballing below the floor gets a sigh and a small move.
 * Accepting ("好/行/成交" without a number) closes at the current price.
 */
export function haggleStep(s: HaggleState, line: string, unit?: string): HaggleState {
  if (s.done) return s;
  const raw = parseZhNumber(line, unit);
  const offer = raw === null ? null : mirror(s, raw);
  const polite = POLITE.test(line);
  const reason = REASON.test(line);
  const round = s.round + 1;
  const accepts = offer === null && /(好|行|成交|可以|就这样|买了)/.test(line);
  if (accepts) return { ...s, round, done: true, deal: s.price, vendorLine: "成交！" };
  if (offer !== null && offer >= s.price) return { ...s, round, done: true, deal: s.price, vendorLine: "好嘞，成交！" };
  const gap = s.price - s.floor;
  const give = gap * (0.25 + (polite ? 0.15 : 0) + (reason ? 0.2 : 0));
  let next = Math.max(s.floor, s.price - give);
  if (offer !== null && offer >= next) return { ...s, round, done: true, deal: offer, vendorLine: "行行行，就这个价，成交！" };
  if (round >= 5) next = Math.max(s.floor, Math.min(next, offer ?? next));
  next = Math.round(next * 100) / 100;
  const done = round >= 5 || (next <= s.floor + 1e-9 && offer !== null && offer >= s.floor);
  const vendorLine = offer !== null && offer < s.floor ? "哎哟，这个价我要亏本了！" : polite || reason ? "看你这么客气，我再让一点儿。" : "不行不行，太低了。";
  return { ...s, price: next, round, done, deal: done ? next : undefined, vendorLine };
}

/** 1 at or past target, 0 at the start price (works for both directions); politeness adds a little (spec: scored on price and politeness). */
export function haggleScore(start: number, target: number, deal: number, politeLines: number): number {
  const range = start - target;
  const price = range === 0 ? 1 : Math.max(0, Math.min(1, (start - deal) / range));
  return Math.min(1, price * 0.85 + Math.min(1, politeLines / 2) * 0.15);
}

export function isPolite(line: string): boolean {
  return POLITE.test(line);
}

// ---- Directions Dash -------------------------------------------------------------
export type DirAction = "straight" | "left" | "right" | "back" | "arrive";

/** The main action in a spoken direction (arrival wins, then turning back, then turns). */
export function directionAction(instr: string): DirAction {
  if (/(就在|到了|到头|就是|那儿就是|在你的?[左右]手边|就到)/.test(instr)) return "arrive";
  if (/(掉头|往回|回头)/.test(instr)) return "back";
  if (/(左拐|往左|左转|向左)/.test(instr)) return "left";
  if (/(右拐|往右|右转|向右)/.test(instr)) return "right";
  return "straight";
}

// ---- Accent Listening ------------------------------------------------------------
/** Why a heard form means the intended word: n/l merger, -eng → -en, etc. */
export function accentWhy(meant: string, heard: string): string {
  const target = pinyin(meant, { toneType: "none", type: "array" }).filter((p) => /^[a-zü]+$/.test(p));
  const got = heard.toLowerCase().split(/\s+/).filter(Boolean);
  const notes = new Set<string>();
  target.forEach((t, i) => {
    const g = got[i];
    if (!g || g === t) return;
    if (t.startsWith("n") && g.startsWith("l")) notes.add(`n → l (n/l merger: ${t} heard as ${g})`);
    else if (t.startsWith("l") && g.startsWith("n")) notes.add(`l → n (n/l merger: ${t} heard as ${g})`);
    else if (t.endsWith("eng") && g.endsWith("en")) notes.add(`-eng → -en (${t} heard as ${g})`);
    else if (t.endsWith("ing") && g.endsWith("in")) notes.add(`-ing → -in (${t} heard as ${g})`);
    else notes.add(`${t} heard as ${g}`);
  });
  return notes.size ? `${[...notes].join("; ")}.` : "Same sounds, just local rhythm.";
}

// ---- speech content checks (Toast Master, Debate, Retell) -------------------------
export function containsLoose(text: string, phrase: string): boolean {
  return normalizeZh(text).includes(normalizeZh(phrase));
}

/** Connectors like "一方面…另一方面…" or "毕竟" found in order in the text. */
export function connectorsUsed(text: string, connectors: readonly string[]): string[] {
  return connectors.filter((c) => {
    const parts = c.split(/…+|\/| \/ /).map((p) => p.trim()).filter(Boolean);
    let from = 0;
    for (const p of parts) {
      const i = text.indexOf(p, from);
      if (i < 0) return false;
      from = i + p.length;
    }
    return parts.length > 0;
  });
}

export const SEQUENCE_WORDS = ["先", "然后", "后来", "接着", "最后", "结果", "于是", "没想到", "首先", "其次"];

export function hanLength(text: string): number {
  return [...normalizeZh(text)].filter((c) => /\p{Script=Han}/u.test(c)).length;
}
