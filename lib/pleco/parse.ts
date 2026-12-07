/**
 * Pleco flashcard export parser. Runs in the browser (Sort the Pile onboarding) and in
 * Node (scripts/pleco-analyze.ts, tests).
 *
 * Supported formats:
 *  1. XML (`<plecoflash formatversion="2">`), what Pleco's "Export Cards" produces today.
 *     Cards carry simplified + traditional headwords, numbered pinyin, a definition,
 *     category assignments and optional review history (`<scoreinfo>`).
 *  2. Text: `headword<TAB>pinyin<TAB>definition`, with `//Category/Sub` lines that set
 *     the category for the cards that follow.
 *  3. Delimited text: `简体[繁體]<TAB>pinyin<TAB>definition` (traditional in brackets),
 *     also accepted inside format 2, plus a 4-column `simp<TAB>trad<TAB>pinyin<TAB>defn`.
 *
 * Robustness: UTF-8 BOM, CRLF line endings, malformed lines (skipped and counted) and
 * duplicate headwords (merged: categories unioned, history kept from the richest copy).
 *
 * Privacy: definitions come from Pleco's licensed dictionaries. We keep only a short
 * first sense for the card, locally on the phone, and never log or commit them.
 */
import { XMLParser } from "fast-xml-parser";
import { numberedToMarks } from "@/lib/zh/text";

export type PlecoHistory = { reviewed: number; correct: number; incorrect: number; lastReviewed?: string; score?: number };

export type ParsedCard = {
  simplified: string;
  traditional?: string;
  /** Tone-marked pinyin ("jīngrén"). */
  pinyin: string;
  /** First sense of the definition, ≤ 80 chars. */
  defnShort: string;
  categories: string[];
  /** From "HSK 3.0/Level N" categories (7-9 → 7). */
  hskLevel?: number;
  history?: PlecoHistory;
};

export type ParseStats = {
  format: "xml" | "text";
  totalEntries: number;
  cards: number;
  duplicates: number;
  malformed: number;
  withHistory: number;
  categories: Record<string, number>;
  hskLevels: Record<string, number>;
  ms: number;
};

export type ParseResult = { cards: ParsedCard[]; stats: ParseStats };

const HAN = /\p{Script=Han}/u;
const MAX_DEFN = 80;

/** Detect the format and parse. Accepts a string or raw bytes (File.arrayBuffer()). */
export function parsePleco(input: string | ArrayBuffer | Uint8Array): ParseResult {
  const text = typeof input === "string" ? input : new TextDecoder("utf-8").decode(input);
  const clean = text.replace(/^﻿/, "");
  return /^\s*(<\?xml|<plecoflash)/.test(clean) ? parseXml(clean) : parseText(clean);
}

/** "HSK 3.0/Level 4" → 4, "HSK 3.0/Level 7-9" → 7. Old HSK (2012) levels are ignored on purpose. */
export function hskFromCategory(cat: string): number | undefined {
  const m = /^HSK 3\.0\/Level (\d)(?:\s*-\s*9)?$/i.exec(cat.trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  return n >= 7 ? 7 : n;
}

/** Pinyin as tone marks whether the export used numbers ("jing1ren2") or marks already. */
export function normalizePinyin(p: string): string {
  const t = p.trim();
  if (!/[1-5]/.test(t)) return t;
  // Compact Pleco style ("jīngrén"): drop spaces between syllables, but mark a syllable
  // boundary before a vowel with an apostrophe as standard pinyin does (xi1an1 → xī'ān).
  const marked = t.replace(/([1-5])\s*(?=[aeoāáǎàēéěèōóǒò])/gi, "$1'").replace(/([1-5])\s+/g, "$1");
  return numberedToMarks(marked);
}

// Part-of-speech labels Pleco (PACE) puts before the senses.
const POS = /^(?:(?:noun|verb|adjective|adverb|measure word|conjunction|preposition|pronoun|particle|interjection|numeral|auxiliary verb|attributive|idiom|onomatopoeia|bound form|abbreviation|suffix|prefix|phrase|literary|dialect|informal|formal|colloquial)\b[\s,;:]*)+/i;

/**
 * First sense of a definition, ≤ 80 chars. Drops the leading POS label, sense numbers
 * and inline examples (which start with Chinese characters), and cuts at the second
 * numbered sense.
 */
export function firstSense(defn: string): string {
  let d = defn.replace(/\s+/g, " ").trim();
  d = d.replace(/^\s*1\s+/, "").replace(POS, "");
  // Cut at the second numbered sense ("… 2 verb …") or a sense marker like "2." / "②".
  const second = d.search(/\s(?:2\.?|②)\s/);
  if (second > 0) d = d.slice(0, second);
  // Inline examples start with a Chinese character; the sense is what precedes them.
  const han = d.search(HAN);
  if (han > 0) d = d.slice(0, han);
  else if (han === 0) {
    // Definition starts with Chinese (cross-reference like "同 'X'"): keep a short slice.
    d = d.slice(0, MAX_DEFN);
  }
  d = d.replace(/[\s;,:]+$/, "").trim();
  if (d.length <= MAX_DEFN) return d;
  // Prefer cutting on a "; " boundary so the gloss stays readable.
  const parts = d.split("; ");
  let out = "";
  for (const p of parts) {
    const next = out ? `${out}; ${p}` : p;
    if (next.length > MAX_DEFN) break;
    out = next;
  }
  return out || `${d.slice(0, MAX_DEFN - 1)}…`;
}

type Acc = { cards: Map<string, ParsedCard>; duplicates: number; malformed: number; total: number };

function addCard(acc: Acc, c: ParsedCard) {
  acc.total++;
  const prev = acc.cards.get(c.simplified);
  if (!prev) { acc.cards.set(c.simplified, c); return; }
  acc.duplicates++;
  prev.categories = [...new Set([...prev.categories, ...c.categories])];
  prev.traditional ??= c.traditional;
  if (!prev.defnShort && c.defnShort) prev.defnShort = c.defnShort;
  if (!prev.pinyin && c.pinyin) prev.pinyin = c.pinyin;
  prev.hskLevel = minDefined(prev.hskLevel, c.hskLevel);
  if (c.history && (!prev.history || c.history.reviewed > prev.history.reviewed)) prev.history = c.history;
}

function minDefined(a?: number, b?: number): number | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.min(a, b);
}

function hskOf(categories: string[]): number | undefined {
  let level: number | undefined;
  for (const c of categories) level = minDefined(level, hskFromCategory(c));
  return level;
}

function finish(acc: Acc, format: ParseStats["format"], started: number): ParseResult {
  const cards = [...acc.cards.values()];
  const categories: Record<string, number> = {};
  const hskLevels: Record<string, number> = {};
  let withHistory = 0;
  for (const c of cards) {
    for (const cat of c.categories) categories[cat] = (categories[cat] ?? 0) + 1;
    const k = c.hskLevel ? String(c.hskLevel) : "none";
    hskLevels[k] = (hskLevels[k] ?? 0) + 1;
    if (c.history && c.history.reviewed > 0) withHistory++;
  }
  return {
    cards,
    stats: { format, totalEntries: acc.total, cards: cards.length, duplicates: acc.duplicates, malformed: acc.malformed, withHistory, categories, hskLevels, ms: Math.round(now() - started) },
  };
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

// ---------------------------------------------------------------- XML

type XmlAttrs = Record<string, string | undefined>;
type XmlHeadword = { "#text"?: string | number; "@_charset"?: string } | string;
type XmlCard = {
  entry?: { headword?: XmlHeadword[]; pron?: ({ "#text"?: string; "@_tones"?: string } | string)[]; defn?: (string | number)[] };
  catassign?: XmlAttrs[];
  scoreinfo?: XmlAttrs[];
};

const ARRAY_TAGS = new Set(["card", "headword", "pron", "defn", "catassign", "scoreinfo", "category"]);

function parseXml(xml: string): ParseResult {
  const started = now();
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    // Keep text as strings: a headword like "一" or a pinyin like "1" must not become a number.
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    isArray: (name) => ARRAY_TAGS.has(name),
  });
  const doc = parser.parse(xml) as { plecoflash?: { cards?: { card?: XmlCard[] } } };
  const acc: Acc = { cards: new Map(), duplicates: 0, malformed: 0, total: 0 };
  for (const card of doc.plecoflash?.cards?.card ?? []) {
    const hws = card.entry?.headword ?? [];
    const text = (h: XmlHeadword | undefined) => (h === undefined ? "" : typeof h === "string" ? h : String(h["#text"] ?? "")).trim();
    const sc = text(hws.find((h) => typeof h !== "string" && h["@_charset"] === "sc") ?? hws[0]);
    const tc = text(hws.find((h) => typeof h !== "string" && h["@_charset"] === "tc"));
    if (!sc || !HAN.test(sc)) { acc.malformed++; continue; }
    const pronRaw = card.entry?.pron?.[0];
    const pron = typeof pronRaw === "string" ? pronRaw : String(pronRaw?.["#text"] ?? "");
    const defn = String(card.entry?.defn?.[0] ?? "");
    const categories = (card.catassign ?? []).map((c) => c["@_category"]).filter((c): c is string => Boolean(c));
    const si = card.scoreinfo?.[0];
    let history: PlecoHistory | undefined;
    if (si) {
      const reviewed = Number(si["@_reviewed"] ?? 0);
      const last = Number(si["@_lastreviewedtime"] ?? 0);
      history = {
        reviewed,
        correct: Number(si["@_correct"] ?? 0),
        incorrect: Number(si["@_incorrect"] ?? 0),
        score: si["@_score"] !== undefined ? Number(si["@_score"]) : undefined,
        lastReviewed: last > 0 ? new Date(last * 1000).toISOString() : undefined,
      };
    }
    addCard(acc, {
      simplified: sc,
      traditional: tc && tc !== sc ? tc : undefined,
      pinyin: normalizePinyin(pron),
      defnShort: firstSense(defn),
      categories,
      hskLevel: hskOf(categories),
      history,
    });
  }
  return finish(acc, "xml", started);
}

// ---------------------------------------------------------------- text

/** Split "简体[繁體]" into its parts. */
function splitHeadword(h: string): { simp: string; trad?: string } {
  const m = /^([^[\]]+)\[([^[\]]+)\]$/.exec(h.trim());
  if (m) return { simp: m[1]!.trim(), trad: m[2]!.trim() };
  return { simp: h.trim() };
}

function parseText(text: string): ParseResult {
  const started = now();
  const acc: Acc = { cards: new Map(), duplicates: 0, malformed: 0, total: 0 };
  let category: string | undefined;
  for (const raw of text.split(/\r?\n|\r/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("//")) {
      // "//HSK 3.0/Level 4" sets the category for the cards that follow; "//" alone clears it.
      category = line.slice(2).trim() || undefined;
      continue;
    }
    const f = raw.split("\t").map((s) => s.trim());
    let simp: string, trad: string | undefined, pinyin: string, defn: string;
    if (f.length >= 4 && HAN.test(f[1] ?? "") && !HAN.test(f[2] ?? "")) {
      // simp<TAB>trad<TAB>pinyin<TAB>defn
      simp = f[0]!; trad = f[1]; pinyin = f[2]!; defn = f.slice(3).join(" ");
    } else if (f.length >= 2) {
      ({ simp, trad } = splitHeadword(f[0]!));
      pinyin = f[1] ?? "";
      defn = f.slice(2).join(" ");
    } else {
      acc.malformed++;
      continue;
    }
    if (!simp || !HAN.test(simp) || HAN.test(pinyin)) { acc.malformed++; continue; }
    const categories = category ? [category] : [];
    addCard(acc, {
      simplified: simp,
      traditional: trad && trad !== simp ? trad : undefined,
      pinyin: normalizePinyin(pinyin),
      defnShort: firstSense(defn),
      categories,
      hskLevel: hskOf(categories),
    });
  }
  return finish(acc, "text", started);
}
