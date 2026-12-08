/**
 * Answer checking helpers for card types: multiple-choice option building and a
 * local judge used for typed answers when the Feedback Engine is unreachable
 * (offline, budget used up, or the route isn't deployed yet).
 *
 * The local judge is deliberately forgiving about punctuation, spaces and full/half
 * width, and accepts pinyin (with or without tones) for single words, because the
 * goal is retrieval practice, not typing practice.
 */
import { normalizeZh, syllables, toPinyin } from "@/lib/zh/text";

export type Option = { zh: string; en: string; pinyin?: string };

/** Small seeded RNG (mulberry32) so option order is stable per card within a render. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function shuffle<T>(xs: T[], rng: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Pick n-1 distractors + the answer, shuffled. Distractors differ from the answer in
 * both text and meaning; for "zh" options we prefer the same character count so the
 * answer can't be spotted by length alone.
 */
export function buildOptions(answer: Option, pool: Option[], n = 4, by: "en" | "zh" = "en", seed = hashString(answer.zh)): Option[] {
  const rng = seeded(seed);
  const key = (o: Option) => (by === "en" ? o.en.toLowerCase() : normalizeZh(o.zh));
  const seen = new Set([key(answer), normalizeZh(answer.zh)]);
  const candidates = shuffle(pool, rng).filter((o) => {
    const k = key(o);
    if (!o.en || !o.zh || seen.has(k) || seen.has(normalizeZh(o.zh))) return false;
    seen.add(k);
    return true;
  });
  const len = [...answer.zh].length;
  candidates.sort((a, b) => (by === "zh" ? Math.abs([...a.zh].length - len) - Math.abs([...b.zh].length - len) : 0));
  return shuffle([answer, ...candidates.slice(0, n - 1)], rng);
}

/** First sense of a gloss, for compact option buttons ("to like; to be fond of" → "to like"). */
export function shortGloss(en: string, max = 42): string {
  const first = en.split(/;\s*/)[0] ?? en;
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
}

function plainPinyin(s: string): string {
  return s.normalize("NFKC").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zü]/gi, "").replace(/ü/g, "v").toLowerCase();
}

export type LocalJudgement = { correct: boolean; score: number; matched?: string; how: "exact" | "normalized" | "pinyin" | "contains" | "none" };

/**
 * Compare an answer with accepted answers.
 *  - exact/normalized Chinese match → correct (score 1)
 *  - pinyin match for the same word (tones optional) → correct (score 0.85)
 *  - answer contains an accepted answer with little extra → correct (score 0.75)
 */
export function localJudge(answer: string, accepted: string[]): LocalJudgement {
  const a = normalizeZh(answer);
  if (!a) return { correct: false, score: 0, how: "none" };
  for (const acc of accepted) {
    if (answer.trim() === acc.trim()) return { correct: true, score: 1, matched: acc, how: "exact" };
    if (a === normalizeZh(acc)) return { correct: true, score: 1, matched: acc, how: "normalized" };
  }
  const ap = plainPinyin(answer);
  if (ap && /^[a-zv]+$/.test(ap) && !/\p{Script=Han}/u.test(answer)) {
    for (const acc of accepted) if (ap === plainPinyin(toPinyin(acc))) return { correct: true, score: 0.85, matched: acc, how: "pinyin" };
  }
  for (const acc of accepted) {
    const n = normalizeZh(acc);
    if (n && a.includes(n) && a.length <= n.length + 3) return { correct: true, score: 0.75, matched: acc, how: "contains" };
  }
  return { correct: false, score: 0, how: "none" };
}

/** Does an answer use a pattern like "既然…就…" (all fixed pieces present, in order)? */
export function usesPattern(answer: string, pattern: string): boolean {
  const pieces = pattern.split(/[…．.\s]+|\.\.\./).map((p) => p.trim()).filter(Boolean);
  if (pieces.length === 0) return false;
  let from = 0;
  for (const p of pieces) {
    const i = answer.indexOf(p, from);
    if (i < 0) return false;
    from = i + p.length;
  }
  return true;
}

/** Tone numbers (1-4, 5 = neutral) per syllable, as heard (一/不 sandhi applied). */
export function toneNumbers(zh: string): number[] {
  return syllables(zh).map((s) => (s.tone === 0 ? 5 : s.tone));
}
