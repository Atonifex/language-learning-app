/**
 * Keeps the learner model moving (spec 6.11: the Progress radar is "updated after each
 * session"; story generation, the Narrator and the planner all read this model).
 *
 * After each finished Daily 15, story chapter, live scene and Free Talk, we gather
 * the evidence since the last update and nudge each skill score toward it:
 *  - card accuracy by card type (first try per card): listening ← listening and
 *    fast-speech cards, reading ← recognition and cloze, speaking ← Say It,
 *    complexity ← pattern cards, accent ← tone cards, register ← register cards;
 *  - his spoken lines (judge and turn scores): speaking ← quality, fluency ← line
 *    length, complexity ← lines that use a curriculum structure, register ← lines
 *    without a register note;
 *  - accent drill scores (already on the 0-100 scale);
 *  - structures he used on his own, and words whose cards just became mature.
 *
 * Why smoothing: one bad evening must not crash a score, and one lucky session must
 * not inflate it. Each signal moves the score by alpha × (evidence gap), where alpha
 * grows with the number of observations and is capped, and every skill's step per
 * update is capped too. "Relative" signals (accuracy, judge scores) are compared with
 * what a learner at his level is expected to hit (FSRS targets ~90% recall, so ~85%
 * first-try accuracy is par): above par nudges the skill up, below par nudges it down.
 *
 * `skillSignals` and `updateLearnerModel` are pure and unit-tested; `refreshLearnerModel`
 * does the IndexedDB reads and the save.
 */
import type { CardType, LearnerModel, SkillScores } from "@/lib/schemas";
import { db, kvGet, kvSet, type Attempt } from "@/lib/local/db";
import { getLearnerModel, saveLearnerModel } from "@/lib/local/profile";
import { structureUses } from "./practice";

export type SkillKey = keyof SkillScores;

/** rel: performance p (0..1) against par e; abs: a mean on the skill's own 0-100 scale. */
export type Signal = { kind: "rel"; p: number; e: number; n: number } | { kind: "abs"; mean: number; n: number };

export type LineEvidence = { context: Attempt["context"]; quality?: number; chars: number; structures: number; registerIssue?: number };

export type LearnerEvidence = {
  cards: { cardType: CardType; correct: boolean }[];
  lines: LineEvidence[];
  /** Accent drill scores, 0-100. */
  accent: number[];
  /** Pattern ids used on his own since the last update. */
  ownStructures: string[];
  /** Word notes whose card crossed into "mature" (stability ≥ 21 days) since the last update. */
  newlyMatureWords: number;
};

export const CARD_SKILL: Record<CardType, SkillKey> = {
  listening: "listening", fast_speech: "listening",
  recognition: "reading", cloze: "reading",
  say_it: "speaking", pattern: "complexity", tone: "accent", register: "register",
};

/** Par for each relative signal (what keeps a score where it is). */
export const PAR = { cards: 0.85, quality: 0.7, length: 0.6, structures: 0.25, register: 0.85 } as const;
/** A line of ~14 Han characters is a full B1 sentence; longer doesn't earn more. */
const FULL_LINE_CHARS = 14;
const MAX_ALPHA = 0.35;
const HALF_N = 6; // with 6 observations alpha is half its cap
const REL_SPAN = 100; // a 10-point accuracy gap aims 10 skill points away
export const MAX_STEP = 8; // per skill per update

/** Free-production contexts: line length and structure use say something there (not on cards). */
const FREE = new Set<Attempt["context"]>(["scene", "free_talk", "game"]);

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Evidence → per-skill signals (pure). */
export function skillSignals(ev: LearnerEvidence): Partial<Record<SkillKey, Signal[]>> {
  const out: Partial<Record<SkillKey, Signal[]>> = {};
  const push = (k: SkillKey, s: Signal) => { (out[k] ??= []).push(s); };

  const byCardSkill = new Map<SkillKey, boolean[]>();
  for (const c of ev.cards) {
    const k = CARD_SKILL[c.cardType];
    byCardSkill.set(k, [...(byCardSkill.get(k) ?? []), c.correct]);
  }
  for (const [k, xs] of byCardSkill) push(k, { kind: "rel", p: xs.filter(Boolean).length / xs.length, e: PAR.cards, n: xs.length });

  const judged = ev.lines.filter((l) => typeof l.quality === "number");
  if (judged.length) push("speaking", { kind: "rel", p: mean(judged.map((l) => l.quality!)), e: PAR.quality, n: judged.length });

  const free = ev.lines.filter((l) => FREE.has(l.context) && l.chars > 0);
  if (free.length) {
    push("fluency", { kind: "rel", p: mean(free.map((l) => Math.min(1, l.chars / FULL_LINE_CHARS))), e: PAR.length, n: free.length });
    push("complexity", { kind: "rel", p: free.filter((l) => l.structures > 0).length / free.length, e: PAR.structures, n: free.length });
  }
  const regChecked = ev.lines.filter((l) => typeof l.registerIssue === "number");
  if (regChecked.length) push("register", { kind: "rel", p: regChecked.filter((l) => !l.registerIssue).length / regChecked.length, e: PAR.register, n: regChecked.length });

  const accent = ev.accent.filter((x) => Number.isFinite(x));
  if (accent.length) push("accent", { kind: "abs", mean: mean(accent), n: accent.length });
  return out;
}

const alphaFor = (n: number) => (MAX_ALPHA * n) / (n + HALF_N);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const round1 = (x: number) => Math.round(x * 10) / 10;

/** One skill score after its signals (pure). */
export function nextSkill(prev: number, signals: readonly Signal[]): number {
  let v = prev;
  for (const s of signals) {
    const a = alphaFor(s.n);
    v += s.kind === "rel" ? a * (s.p - s.e) * REL_SPAN : a * (s.mean - v);
  }
  return round1(clamp(clamp(v, prev - MAX_STEP, prev + MAX_STEP), 0, 100));
}

export function hasEvidence(ev: LearnerEvidence): boolean {
  return ev.cards.length + ev.lines.length + ev.accent.length + ev.ownStructures.length + ev.newlyMatureWords > 0;
}

/** The next learner model (pure). Level and HSK band stay with placement; everything else moves. */
export function updateLearnerModel(prev: LearnerModel, ev: LearnerEvidence, now = new Date()): LearnerModel {
  const sig = skillSignals(ev);
  const skillScores = { ...prev.skillScores };
  for (const k of Object.keys(skillScores) as SkillKey[]) {
    const s = sig[k];
    if (s?.length) skillScores[k] = nextSkill(prev.skillScores[k], s);
  }
  return {
    ...prev,
    skillScores,
    knownWordCount: prev.knownWordCount + Math.max(0, Math.round(ev.newlyMatureWords)),
    structuresUsed: [...new Set([...prev.structuresUsed, ...ev.ownStructures])],
    updatedAt: now.toISOString(),
  };
}

// ---- IndexedDB -------------------------------------------------------------------

const CURSOR_KEY = "learner.evidenceCursor";
const MATURE_DAYS = 21;

/** Accent drill attempts store accent/azure/tone; other surfaces use overall/accuracy. */
function accentScoreOf(a: Pick<Attempt, "scores">): number | undefined {
  const s = a.scores;
  if (!s) return undefined;
  const v = s.accent ?? s.azure ?? s.overall ?? s.accuracy ?? s.tone;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Everything learned since `since` (exclusive), from the local DB. */
export async function gatherEvidence(since: string, until = new Date().toISOString()): Promise<LearnerEvidence> {
  const d = db();
  const [logs, attempts, uses] = await Promise.all([
    d.reviewLogs.where("reviewedAt").between(since, until, false, true).toArray(),
    d.attempts.where("createdAt").between(since, until, false, true).toArray(),
    structureUses(),
  ]);
  // First try per card: same-session relearning repeats would inflate accuracy.
  logs.sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  const first = new Map<string, boolean>();
  for (const l of logs) if (!first.has(l.cardId)) first.set(l.cardId, l.rating > 1);
  const cards = (await d.cards.bulkGet([...first.keys()])).filter((c): c is NonNullable<typeof c> => !!c);
  const matured = logs.filter((l) => l.before.stability < MATURE_DAYS && l.after.stability >= MATURE_DAYS).map((l) => l.cardId);
  const maturedCards = (await d.cards.bulkGet([...new Set(matured)])).filter((c): c is NonNullable<typeof c> => !!c);
  const maturedNotes = (await d.notes.bulkGet([...new Set(maturedCards.map((c) => c.noteId))])).filter((n) => n?.kind === "word");

  const lines: LineEvidence[] = [];
  const accent: number[] = [];
  for (const a of attempts) {
    const s = a.scores ?? {};
    if (a.context === "drill") {
      const v = accentScoreOf(a);
      if (v !== undefined) accent.push(v);
    } else if (typeof s.chars === "number") {
      lines.push({ context: a.context, quality: s.quality, chars: s.chars, structures: s.structures ?? 0, registerIssue: s.registerIssue });
    }
  }
  return {
    cards: cards.map((c) => ({ cardType: c.cardType, correct: first.get(c.id) ?? false })),
    lines,
    accent,
    ownStructures: [...new Set(uses.filter((u) => u.at > since && u.at <= until).map((u) => u.id))],
    newlyMatureWords: new Set(maturedNotes.map((n) => n!.id)).size,
  };
}

let chain: Promise<unknown> = Promise.resolve();

/**
 * Recompute and save the learner model from the evidence since the last refresh. Runs
 * serialized (two surfaces finishing at once must not double-count), and each piece
 * of evidence is counted once thanks to a cursor in kv. Returns the saved model, or
 * the unchanged one when there was nothing new.
 */
export function refreshLearnerModel(now = new Date()): Promise<LearnerModel> {
  const run = chain.then(async () => {
    const prev = await getLearnerModel();
    const since = await kvGet<string>(CURSOR_KEY, prev.updatedAt);
    const until = now.toISOString();
    const ev = await gatherEvidence(since, until);
    if (!hasEvidence(ev)) return prev;
    const next = updateLearnerModel(prev, ev, now);
    const saved = await saveLearnerModel({ skillScores: next.skillScores, knownWordCount: next.knownWordCount, structuresUsed: next.structuresUsed });
    await kvSet(CURSOR_KEY, until);
    return saved;
  });
  chain = run.catch(() => undefined);
  return run;
}

/** UI helper: refresh in the background; Progress picks it up on its next load. */
export function refreshLearnerModelSoon(): void {
  void refreshLearnerModel().catch(() => undefined);
}
