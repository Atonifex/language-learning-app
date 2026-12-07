/**
 * Sort the Pile persistence: turns a parsed Pleco export into lexicon entries, runs
 * the estimate → plan → triage steps against IndexedDB, and keeps a small resumable
 * state in kv so the flow survives closing the app mid-triage (spec: "stoppable
 * anytime, resumes").
 *
 * Status mapping in the lexicon:
 *   known    → counts for comprehensibility, no card
 *   learning → has a note + cards (fuzzy or new-and-wanted)
 *   later    → parked; can be triaged another day
 *   triage   → waiting in the swipe queue
 *   ignored  → "don't care"
 */
import { db, kvGet, kvSet, localWrite, type LexiconEntry } from "@/lib/local/db";
import { saveLearnerModel } from "@/lib/local/profile";
import { createNotesFromItems } from "@/lib/srs/factory";
import type { ParsedCard, ParseStats } from "./parse";
import { buildPile, estimateLevels, planPile, stratifiedSample, SWIPE_MEANING, topicsFor, type LevelEstimate, type PileWord, type Swipe } from "./triage";

export const STATE_KEY = "sortPile:v1";

export type SortState = {
  phase: "upload" | "estimate" | "triage" | "done";
  fileName?: string;
  stats?: Pick<ParseStats, "cards" | "duplicates" | "malformed" | "withHistory" | "format">;
  pileSize: number;
  alreadyKnown: number; // words already known/learning in the lexicon before import
  sample: string[];
  answers: Record<string, boolean>;
  estimates: LevelEstimate[];
  estimatedKnown: number;
  autoKnown: number;
  later: number;
  queue: string[];
  pos: number;
  counts: Record<Swipe, number>;
  seed: number;
  updatedAt: string;
};

export const EMPTY_STATE: SortState = {
  phase: "upload", pileSize: 0, alreadyKnown: 0, sample: [], answers: {}, estimates: [], estimatedKnown: 0, autoKnown: 0, later: 0,
  queue: [], pos: 0, counts: { right: 0, up: 0, left: 0, down: 0 }, seed: 1, updatedAt: new Date(0).toISOString(),
};

export async function loadState(): Promise<SortState> {
  return { ...EMPTY_STATE, ...(await kvGet<Partial<SortState>>(STATE_KEY, {})) };
}

export async function saveState(s: SortState): Promise<SortState> {
  const next = { ...s, updatedAt: new Date().toISOString() };
  await kvSet(STATE_KEY, next);
  return next;
}

export async function resetState(): Promise<void> {
  await kvSet(STATE_KEY, EMPTY_STATE);
}

type HskWord = { zh: string; pinyin: string; hsk: number; en: string };
let hskCache: Map<string, HskWord> | null = null;

/** HSK 3.0 list (lazy: ~0.9 MB, only needed during onboarding and estimation). */
export async function hskMap(): Promise<Map<string, HskWord>> {
  if (hskCache) return hskCache;
  const list = (await import("@/data/lexicon/hsk30.json")).default as HskWord[];
  hskCache = new Map(list.map((w) => [w.zh, w]));
  return hskCache;
}

/** Lexicon entry → the triage view of a word. */
export function toPileWord(e: LexiconEntry): PileWord {
  const categories = e.categories ?? [];
  const topics = topicsFor(e.en ?? "", categories);
  const h = e.plecoHistory;
  return { zh: e.zh, pinyin: e.pinyin ?? "", en: e.en ?? "", level: e.hsk ?? 0, categories, history: h, topics, relevance: 0 };
}

const CHUNK = 1500;

/**
 * Step 1: store the parsed cards in the lexicon (dedupe against what's there) and draw
 * the estimation sample. Words already known/learning/ignored are left alone.
 */
export async function importParsed(cards: ParsedCard[], meta: { fileName: string; stats: ParseStats }, seed = Date.now() % 100_000): Promise<SortState> {
  const hsk = await hskMap();
  const existing = new Map((await db().lexicon.toArray()).map((e) => [e.zh, e]));
  const settled = new Set([...existing.values()].filter((e) => e.status === "known" || e.status === "learning" || e.status === "ignored").map((e) => e.zh));
  const now = new Date().toISOString();
  const rows: LexiconEntry[] = [];
  for (const c of cards) {
    if (settled.has(c.simplified)) continue;
    const prev = existing.get(c.simplified);
    const hw = hsk.get(c.simplified);
    rows.push({
      zh: c.simplified,
      traditional: c.traditional ?? prev?.traditional,
      pinyin: c.pinyin || hw?.pinyin || prev?.pinyin,
      // Prefer the open CC-CEDICT gloss when we have one; fall back to Pleco's first sense.
      en: hw?.en || c.defnShort || prev?.en,
      hsk: c.hskLevel ?? hw?.hsk ?? prev?.hsk,
      status: "unseen",
      source: "pleco",
      categories: [...new Set([...(prev?.categories ?? []), ...c.categories])],
      plecoHistory: c.history ? { reviewed: c.history.reviewed, correct: c.history.correct, incorrect: c.history.incorrect, lastReviewed: c.history.lastReviewed } : prev?.plecoHistory,
      tags: prev?.tags,
      updatedAt: now,
    });
  }
  for (let i = 0; i < rows.length; i += CHUNK) await localWrite("lexicon", rows.slice(i, i + CHUNK));
  const pile = buildPile(rows.map(toParsedLike), (zh) => hsk.get(zh)?.hsk);
  const sample = stratifiedSample(pile, 40, seed).map((w) => w.zh);
  return saveState({
    ...EMPTY_STATE,
    phase: "estimate",
    fileName: meta.fileName,
    stats: { cards: meta.stats.cards, duplicates: meta.stats.duplicates, malformed: meta.stats.malformed, withHistory: meta.stats.withHistory, format: meta.stats.format },
    pileSize: rows.length,
    alreadyKnown: settled.size,
    sample,
    seed,
  });
}

function toParsedLike(e: LexiconEntry): ParsedCard {
  return { simplified: e.zh, traditional: e.traditional, pinyin: e.pinyin ?? "", defnShort: e.en ?? "", categories: e.categories ?? [], hskLevel: e.hsk, history: e.plecoHistory };
}

/** The sample words with their data, for the estimate screen. */
export async function sampleWords(s: SortState): Promise<LexiconEntry[]> {
  const rows = await db().lexicon.bulkGet(s.sample);
  return rows.filter((r): r is LexiconEntry => Boolean(r));
}

/**
 * Step 2: from the yes/no answers, estimate per-level known rates and split the pile.
 * Writes statuses in bulk and stores the ordered triage queue.
 */
export async function finishEstimate(s: SortState, answers: Record<string, boolean>): Promise<SortState> {
  const pileRows = await db().lexicon.where("status").equals("unseen").and((e) => e.source === "pleco").toArray();
  const hsk = await hskMap();
  const pile = buildPile(pileRows.map(toParsedLike), (zh) => hsk.get(zh)?.hsk);
  const levelOf = new Map(pile.map((w) => [w.zh, w.level]));
  const estimates = estimateLevels(
    Object.entries(answers).map(([zh, known]) => ({ level: levelOf.get(zh) ?? 0, known })),
    pile.map((w) => w.level),
  );
  const plan = planPile(pile, estimates);
  const now = new Date().toISOString();
  const byZh = new Map(pileRows.map((e) => [e.zh, e]));
  const update = (words: PileWord[], status: LexiconEntry["status"]) => words.map((w) => ({ ...byZh.get(w.zh)!, status, updatedAt: now }));
  // Sample answers are direct evidence: "yes" → known regardless of band.
  const answeredKnown = new Set(Object.entries(answers).filter(([, k]) => k).map(([zh]) => zh));
  const triage = plan.triage.filter((w) => !answeredKnown.has(w.zh));
  const known = [...plan.known, ...plan.triage.filter((w) => answeredKnown.has(w.zh)), ...plan.later.filter((w) => answeredKnown.has(w.zh))];
  const later = plan.later.filter((w) => !answeredKnown.has(w.zh));
  const rows = [...update(known, "known"), ...update(later, "later"), ...update(triage, "triage")];
  for (let i = 0; i < rows.length; i += CHUNK) await localWrite("lexicon", rows.slice(i, i + CHUNK));
  await saveLearnerModel({ knownWordCount: plan.estimatedKnown + s.alreadyKnown });
  // Nothing in the middle band (e.g. everything known or parked): skip straight to the end screen.
  return saveState({ ...s, phase: triage.length ? "triage" : "done", answers, estimates, estimatedKnown: plan.estimatedKnown, autoKnown: known.length, later: later.length, queue: triage.map((w) => w.zh), pos: 0 });
}

/** Load the next few triage words (for preloading audio and rendering the stack). */
export async function upcoming(s: SortState, n = 5): Promise<LexiconEntry[]> {
  const ids = s.queue.slice(s.pos, s.pos + n);
  const rows = await db().lexicon.bulkGet(ids);
  return rows.filter((r): r is LexiconEntry => Boolean(r));
}

/**
 * Step 3: one swipe. Updates the lexicon and, for "fuzzy" and "new & want", creates a
 * word note (cards are made by the factory; example sentences arrive in the background).
 */
export async function applySwipe(s: SortState, entry: LexiconEntry, dir: Swipe): Promise<SortState> {
  const meaning = SWIPE_MEANING[dir];
  const tags = [...new Set([...(entry.tags ?? []), `triage:${dir}`])];
  await localWrite("lexicon", { ...entry, status: meaning.status, tags, updatedAt: new Date().toISOString() });
  if (meaning.card && entry.en) {
    const personal = (entry.categories ?? []).find((c) => !/^HSK\b/i.test(c));
    await createNotesFromItems([{
      kind: "word",
      zh: entry.zh,
      en: entry.en,
      pinyin: entry.pinyin,
      traditional: entry.traditional,
      hsk: entry.hsk,
      tags: ["pleco", dir === "up" ? "fuzzy" : "new", ...topicsFor(entry.en, entry.categories ?? [])],
      sourceRef: personal ? `pleco:${personal}` : entry.hsk ? `pleco:HSK ${entry.hsk === 7 ? "7-9" : entry.hsk}` : "pleco",
    }], "pleco");
  }
  const next: SortState = { ...s, pos: s.pos + 1, counts: { ...s.counts, [dir]: s.counts[dir] + 1 } };
  if (next.pos >= next.queue.length) next.phase = "done";
  return saveState(next);
}

export async function finishTriage(s: SortState): Promise<SortState> {
  return saveState({ ...s, phase: "done" });
}

/** Numbers for the end screen: "You know about N words. M queued. Up to 15 new a day." */
export async function summary(s: SortState): Promise<{ knownWords: number; queued: number; later: number }> {
  const known = await db().lexicon.where("status").equals("known").count();
  const queued = await db().notes.where("source").equals("pleco").count();
  // Words we never asked about are estimated (level rate × count); asked ones are counted.
  return { knownWords: Math.max(known, Math.round(s.estimatedKnown + s.alreadyKnown + s.counts.right * 0.3)), queued, later: s.later };
}
