/**
 * "Sort the Pile" triage maths (spec 6.1 step 3). Pure functions, unit-tested.
 *
 * The idea: Ivan's Pleco export has ~11,500 words. Asking about every one would take
 * hours, so we *estimate before asking*:
 *  1. Sample ~40 words stratified by HSK level and ask "know it?".
 *  2. Infer a known rate per level (smoothed, so 4/4 doesn't claim 100%).
 *  3. Each word gets a prior = its level's rate, shifted by its Pleco review history.
 *     prior > 0.9 → known (no card)   prior < 0.5 → "later" pool   otherwise → swipe triage.
 *  4. The swipe queue is ordered by relevance: words about family, travel, food,
 *     business and feelings, and words from his personal decks, jump the queue.
 *
 * This is the vocabulary-size-test logic used in research (e.g. Nation's VST): a
 * stratified sample per frequency band, extrapolated to the band's size.
 */
import type { ParsedCard } from "./parse";

export type Level = number; // 1-7 (7 = HSK 7-9), 0 = not in HSK (personal deck words)

export type PileWord = {
  zh: string;
  pinyin: string;
  en: string;
  level: Level;
  categories: string[];
  history?: ParsedCard["history"];
  relevance: number;
  topics: string[];
};

export const KNOWN_THRESHOLD = 0.9;
export const LATER_THRESHOLD = 0.5;
export const DEFAULT_SAMPLE = 40;
export const MIN_PER_LEVEL = 3;

// ---- relevance ---------------------------------------------------------------

/** Keyword lists on the English gloss. Word-boundary matched, lower case. */
export const TOPIC_KEYWORDS: Record<string, string[]> = {
  family: ["family", "mother", "father", "mom", "dad", "parent", "son", "daughter", "brother", "sister", "uncle", "aunt", "grandfather", "grandmother", "grandparent", "wife", "husband", "child", "children", "baby", "relative", "marry", "marriage", "wedding", "home", "household", "in-law", "elder", "filial", "nephew", "niece", "cousin", "fiance", "fiancee", "spouse"],
  travel: ["travel", "trip", "tour", "tourist", "hotel", "airport", "flight", "plane", "train", "station", "ticket", "passport", "luggage", "suitcase", "map", "road", "mountain", "lake", "river", "scenery", "temple", "museum", "taxi", "bus", "subway", "metro", "highway", "border", "visa", "journey", "abroad", "sightseeing", "guide", "village", "countryside"],
  food: ["food", "eat", "drink", "meal", "dish", "rice", "noodle", "dumpling", "tea", "wine", "liquor", "beer", "restaurant", "cook", "cooking", "spicy", "sweet", "sour", "salty", "bitter", "delicious", "taste", "fruit", "vegetable", "meat", "pork", "beef", "chicken", "fish", "soup", "breakfast", "lunch", "dinner", "banquet", "toast", "hungry", "full", "chopsticks", "bowl", "menu"],
  business: ["business", "company", "market", "price", "cost", "contract", "negotiate", "negotiation", "invest", "investment", "profit", "sales", "sell", "buy", "customer", "client", "partner", "cooperate", "cooperation", "meeting", "manager", "boss", "employee", "salary", "budget", "finance", "economy", "economic", "trade", "enterprise", "industry", "product", "brand", "strategy", "competition", "revenue", "deal", "export", "import", "commerce", "commercial", "office", "colleague"],
  feelings: ["feel", "feeling", "emotion", "happy", "sad", "angry", "anxious", "worry", "worried", "afraid", "fear", "love", "miss", "lonely", "embarrassed", "shy", "proud", "jealous", "regret", "disappointed", "excited", "nervous", "upset", "moved", "grateful", "comfort", "hurt", "heart", "mood", "tired", "bored", "surprised", "relieved", "hate", "like", "care", "trust"],
};

/** Pleco categories that are business-themed (Ivan's Business Chinese class decks). */
const BUSINESS_CATEGORY = /business|bus chin|商务/i;

const wordRegexCache = new Map<string, RegExp>();
function hasWord(text: string, w: string): boolean {
  let r = wordRegexCache.get(w);
  if (!r) { r = new RegExp(`(^|[^a-z])${w.replace(/[-]/g, "\\-")}(s|es|d|ed|ing)?($|[^a-z])`, "i"); wordRegexCache.set(w, r); }
  return r.test(text);
}

export function topicsFor(en: string, categories: string[]): string[] {
  const t = en.toLowerCase();
  const out = Object.entries(TOPIC_KEYWORDS).filter(([, kws]) => kws.some((k) => hasWord(t, k))).map(([topic]) => topic);
  if (categories.some((c) => BUSINESS_CATEGORY.test(c)) && !out.includes("business")) out.push("business");
  return out;
}

/** A personal deck is any category that isn't an HSK list. */
export function isPersonalCategory(c: string): boolean {
  return !/^HSK\b/i.test(c);
}

/**
 * Relevance score: +3 for a goal topic (family first, it's his biggest goal), +2 per
 * extra topic, +2 for personal decks (he chose those words himself), +1 if he reviewed
 * it in Pleco before. Lower HSK levels break ties (more frequent words first).
 */
export function relevanceScore(topics: string[], categories: string[], history?: ParsedCard["history"]): number {
  let s = 0;
  if (topics.length) s += 3 + (topics.length - 1) * 2;
  if (topics.includes("family")) s += 1;
  if (categories.some(isPersonalCategory)) s += 2;
  if (history && history.reviewed > 0) s += 1;
  return s;
}

/** Build the pile from parsed cards, filling HSK level from the HSK list when Pleco had none. */
export function buildPile(cards: ParsedCard[], hskLevelOf: (zh: string) => number | undefined, exclude: ReadonlySet<string> = new Set()): PileWord[] {
  const out: PileWord[] = [];
  for (const c of cards) {
    if (exclude.has(c.simplified)) continue;
    const level = c.hskLevel ?? hskLevelOf(c.simplified) ?? 0;
    const topics = topicsFor(c.defnShort, c.categories);
    out.push({ zh: c.simplified, pinyin: c.pinyin, en: c.defnShort, level, categories: c.categories, history: c.history, topics, relevance: relevanceScore(topics, c.categories, c.history) });
  }
  return out;
}

// ---- estimation --------------------------------------------------------------

/** Deterministic RNG (mulberry32) so a resumed session draws the same sample. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stratified sample: every HSK level present gets at least MIN_PER_LEVEL words; the
 * rest is allocated in proportion to the square root of level size (so the huge 7-9
 * band doesn't swallow the sample, but still gets more than level 1). Personal-deck
 * words (level 0) are not sampled: they always go to triage.
 */
export function stratifiedSample(pile: PileWord[], n = DEFAULT_SAMPLE, seed = 1): PileWord[] {
  const r = rng(seed);
  const byLevel = groupByLevel(pile.filter((w) => w.level > 0));
  const levels = [...byLevel.keys()].sort((a, b) => a - b);
  if (levels.length === 0) return [];
  const alloc = new Map<number, number>();
  const base = Math.min(MIN_PER_LEVEL, Math.floor(n / levels.length));
  let left = n;
  for (const l of levels) { const k = Math.min(base, byLevel.get(l)!.length); alloc.set(l, k); left -= k; }
  const weights = levels.map((l) => Math.sqrt(byLevel.get(l)!.length));
  const wsum = weights.reduce((a, b) => a + b, 0);
  levels.forEach((l, i) => {
    const extra = Math.floor((left * weights[i]!) / wsum);
    alloc.set(l, Math.min(byLevel.get(l)!.length, alloc.get(l)! + extra));
  });
  // Hand out any rounding remainder to the biggest levels.
  let total = [...alloc.values()].reduce((a, b) => a + b, 0);
  for (const l of [...levels].sort((a, b) => byLevel.get(b)!.length - byLevel.get(a)!.length)) {
    if (total >= n) break;
    if (alloc.get(l)! < byLevel.get(l)!.length) { alloc.set(l, alloc.get(l)! + 1); total++; }
  }
  const sample: PileWord[] = [];
  for (const l of levels) {
    const words = [...byLevel.get(l)!];
    for (let i = 0; i < alloc.get(l)! && words.length; i++) sample.push(words.splice(Math.floor(r() * words.length), 1)[0]!);
  }
  // Interleave levels so the quiz doesn't feel like it's getting harder and harder.
  return sample.map((w) => ({ w, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.w);
}

function groupByLevel(pile: PileWord[]): Map<number, PileWord[]> {
  const m = new Map<number, PileWord[]>();
  for (const w of pile) { const l = m.get(w.level) ?? []; l.push(w); m.set(w.level, l); }
  return m;
}

export type LevelEstimate = { level: Level; asked: number; known: number; rate: number; band: "known" | "triage" | "later" };

/**
 * Known rate per level, smoothed with a Jeffreys prior: (known + 0.5) / (asked + 1).
 * Why Jeffreys and not Laplace (+1/+2): with only ~5 sampled words per level, Laplace
 * caps a perfect 5/5 at 0.857, so no level could ever clear the 90% "known" bar.
 * Jeffreys gives 5/5 → 0.92 and 4/4 → 0.90 (not quite), which matches intuition.
 * Levels without answers borrow from the level below (a higher level is assumed no
 * better known), and default to 0.5 if nothing was asked.
 */
export function estimateLevels(answers: { level: Level; known: boolean }[], levels: Level[]): LevelEstimate[] {
  const byLevel = new Map<number, { asked: number; known: number }>();
  for (const a of answers) {
    const s = byLevel.get(a.level) ?? { asked: 0, known: 0 };
    s.asked++; if (a.known) s.known++;
    byLevel.set(a.level, s);
  }
  const sorted = [...new Set(levels)].filter((l) => l > 0).sort((a, b) => a - b);
  const out: LevelEstimate[] = [];
  let prevRate: number | undefined;
  for (const level of sorted) {
    const s = byLevel.get(level) ?? { asked: 0, known: 0 };
    let rate = s.asked > 0 ? (s.known + 0.5) / (s.asked + 1) : prevRate ?? 0.5;
    if (s.asked === 0 && prevRate !== undefined) rate = Math.min(prevRate, rate);
    out.push({ level, asked: s.asked, known: s.known, rate, band: bandFor(rate) });
    prevRate = rate;
  }
  return out;
}

export function bandFor(p: number): LevelEstimate["band"] {
  return p > KNOWN_THRESHOLD ? "known" : p < LATER_THRESHOLD ? "later" : "triage";
}

/**
 * Per-word prior: level rate shifted by Pleco history. Each correct review (max 3)
 * adds 0.1, each incorrect (max 3) subtracts 0.08, an old success counts a bit less
 * than a recent one (memory decays). A "Mastered" category is a strong signal.
 */
export function wordPrior(w: Pick<PileWord, "level" | "history" | "categories">, levelRate: number, now: Date = new Date()): number {
  let p = levelRate;
  const h = w.history;
  if (h && h.reviewed > 0) {
    const yearsAgo = h.lastReviewed ? (now.getTime() - new Date(h.lastReviewed).getTime()) / (365 * 86_400_000) : 3;
    const decay = yearsAgo > 4 ? 0.5 : yearsAgo > 2 ? 0.75 : 1;
    p += 0.1 * Math.min(h.correct, 3) * decay - 0.08 * Math.min(h.incorrect, 3);
  }
  if (w.categories.some((c) => /mastered|已经学的/i.test(c))) p += 0.15;
  return Math.max(0, Math.min(1, p));
}

export type Plan = { known: PileWord[]; later: PileWord[]; triage: PileWord[]; estimates: LevelEstimate[]; estimatedKnown: number };

/** Split the pile into known / later / triage and estimate the total known words. */
export function planPile(pile: PileWord[], estimates: LevelEstimate[], now: Date = new Date()): Plan {
  const rate = new Map(estimates.map((e) => [e.level, e.rate]));
  const known: PileWord[] = [], later: PileWord[] = [], triage: PileWord[] = [];
  let estimatedKnown = 0;
  for (const w of pile) {
    if (w.level === 0) { triage.push(w); estimatedKnown += 0.5; continue; } // personal deck words: always ask
    const p = wordPrior(w, rate.get(w.level) ?? 0.5, now);
    estimatedKnown += p;
    const band = bandFor(p);
    (band === "known" ? known : band === "later" ? later : triage).push(w);
  }
  return { known, later, triage: orderTriage(triage), estimates, estimatedKnown: Math.round(estimatedKnown) };
}

/** Relevance first, then lower HSK level (more frequent), then alphabetical for stability. */
export function orderTriage(words: PileWord[]): PileWord[] {
  return [...words].sort((a, b) => b.relevance - a.relevance || (a.level || 8) - (b.level || 8) || a.zh.localeCompare(b.zh));
}

export type Swipe = "right" | "up" | "left" | "down";
export const SWIPE_MEANING: Record<Swipe, { label: string; status: "known" | "learning" | "ignored"; card: boolean }> = {
  right: { label: "Know it cold", status: "known", card: false },
  up: { label: "Fuzzy", status: "learning", card: true },
  left: { label: "New, want it", status: "learning", card: true },
  down: { label: "Don't care", status: "ignored", card: false },
};

/** Final tally for the end screen: known estimate plus triage decisions. */
export function endSummary(estimatedKnownBefore: number, swipes: Swipe[], preexistingKnown = 0) {
  const right = swipes.filter((s) => s === "right").length;
  const queued = swipes.filter((s) => s === "up" || s === "left").length;
  return { knownWords: Math.round(estimatedKnownBefore + preexistingKnown + right * 0.5), queued };
}
