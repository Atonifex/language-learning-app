/**
 * The adaptive yes/no word grid (spec 6.1 placement, step a).
 *
 * Each round shows 10 tiles: 8 real two-character HSK words from the current level
 * and 2 fake words (20%) from the same level's trap bank, shuffled. He taps the ones
 * he knows. After each round the level moves on the corrected hit rate:
 *   p ≥ 0.8 → one level up,  p < 0.5 → one level down,  otherwise stay.
 * That is a simple staircase: it spends its few rounds near his boundary, where the
 * answers carry the most information, instead of asking about HSK 1 words he
 * obviously knows.
 *
 * Stop rule: 6 rounds at most, or 4 once the staircase has reversed direction (he
 * went up and then down, or the reverse), because a reversal means we've bracketed
 * the boundary. Six rounds × 10 tiles ≈ 90 seconds.
 *
 * The state is plain JSON so the onboarding state (kv) can store it and resume mid-grid.
 */
import { correctForFalseAlarms, estimateVocab, tallyAnswers, type GridAnswer, type VocabEstimate } from "./estimate";
import { hashString, mulberry32, shuffle } from "./rng";
import type { FakeWordBank } from "./fake-words";

export const REAL_PER_ROUND = 8;
export const FAKE_PER_ROUND = 2;
export const MAX_ROUNDS = 6;
export const MIN_ROUNDS = 4;
export const START_LEVEL = 3;
export const UP_AT = 0.8;
export const DOWN_BELOW = 0.5;

export type GridItem = { zh: string; level: number; fake: boolean };
export type GridRound = { level: number; items: GridItem[]; yes?: string[] };
export type GridState = { seed: number; rounds: GridRound[]; done: boolean };

/** Real words available per level (two-character only, to match the traps' shape). */
export type WordPool = Record<string, string[]>;

export type Move = "up" | "down" | "stay";

/** Staircase decision for one round, using the pooled false-alarm rate so far. */
export function decideMove(hitRate: number, falseAlarmRate: number): Move {
  const p = correctForFalseAlarms(hitRate, falseAlarmRate);
  if (p >= UP_AT) return "up";
  if (p < DOWN_BELOW) return "down";
  return "stay";
}

export function clampLevel(l: number): number {
  return Math.max(1, Math.min(7, l));
}

function usedWords(state: GridState): Set<string> {
  return new Set(state.rounds.flatMap((r) => r.items.map((i) => i.zh)));
}

/** Build one round's tiles, deterministic for (seed, round index, level). */
export function makeRound(opts: { pool: WordPool; fakes: FakeWordBank; level: number; seed: number; index: number; exclude: Set<string> }): GridRound {
  const rng = mulberry32(hashString(`${opts.seed}:${opts.index}:${opts.level}`));
  const real = shuffle((opts.pool[String(opts.level)] ?? []).filter((w) => !opts.exclude.has(w)), rng).slice(0, REAL_PER_ROUND);
  const fake = shuffle((opts.fakes[String(opts.level)] ?? []).filter((w) => !opts.exclude.has(w)), rng).slice(0, FAKE_PER_ROUND);
  const items: GridItem[] = [...real.map((zh) => ({ zh, level: opts.level, fake: false })), ...fake.map((zh) => ({ zh, level: opts.level, fake: true }))];
  return { level: opts.level, items: shuffle(items, rng) };
}

export function newGrid(pool: WordPool, fakes: FakeWordBank, seed: number): GridState {
  return { seed, done: false, rounds: [makeRound({ pool, fakes, level: START_LEVEL, seed, index: 0, exclude: new Set() })] };
}

/** All answered tiles so far, as estimator input. */
export function gridAnswers(state: GridState): GridAnswer[] {
  return state.rounds.filter((r) => r.yes).flatMap((r) => {
    const yes = new Set(r.yes);
    return r.items.map((i) => ({ ...i, yes: yes.has(i.zh) }));
  });
}

/** Sequence of moves the staircase has made (for the stop rule and tests). */
export function moves(state: GridState): Move[] {
  const out: Move[] = [];
  for (let i = 1; i < state.rounds.length; i++) {
    const d = state.rounds[i]!.level - state.rounds[i - 1]!.level;
    out.push(d > 0 ? "up" : d < 0 ? "down" : "stay");
  }
  return out;
}

function reversed(ms: Move[]): boolean {
  const dirs = ms.filter((m) => m !== "stay");
  return dirs.some((m, i) => i > 0 && m !== dirs[i - 1]);
}

export type RoundFeedback = {
  level: number;
  hits: number;
  realShown: number;
  fakesCaught: string[]; // traps he said yes to
  fakesAvoided: string[];
  missed: string[]; // real words he didn't tick (shown with meanings in the UI)
  move: Move;
};

/**
 * Record the current round's "yes" tiles and advance: decide the move, then either
 * finish or build the next round. Returns the new state and what to tell him.
 */
export function answerRound(state: GridState, yes: readonly string[], pool: WordPool, fakes: FakeWordBank): { state: GridState; feedback: RoundFeedback } {
  const idx = state.rounds.length - 1;
  const cur = state.rounds[idx];
  if (!cur || cur.yes || state.done) throw new Error("No open grid round");
  const yesSet = new Set(yes.filter((z) => cur.items.some((i) => i.zh === z)));
  const answered: GridRound = { ...cur, yes: [...yesSet] };
  const rounds = [...state.rounds.slice(0, idx), answered];
  const base: GridState = { ...state, rounds };

  const real = cur.items.filter((i) => !i.fake);
  const hits = real.filter((i) => yesSet.has(i.zh)).length;
  const { fakesShown, fakesYes } = tallyAnswers(gridAnswers(base));
  const move = decideMove(real.length ? hits / real.length : 0, fakesShown ? fakesYes / fakesShown : 0);
  const feedback: RoundFeedback = {
    level: cur.level,
    hits,
    realShown: real.length,
    fakesCaught: cur.items.filter((i) => i.fake && yesSet.has(i.zh)).map((i) => i.zh),
    fakesAvoided: cur.items.filter((i) => i.fake && !yesSet.has(i.zh)).map((i) => i.zh),
    missed: real.filter((i) => !yesSet.has(i.zh)).map((i) => i.zh),
    move,
  };

  const nextLevel = clampLevel(cur.level + (move === "up" ? 1 : move === "down" ? -1 : 0));
  const ms = [...moves(base), nextLevel > cur.level ? "up" as const : nextLevel < cur.level ? "down" as const : "stay" as const];
  const done = rounds.length >= MAX_ROUNDS || (rounds.length >= MIN_ROUNDS && reversed(ms));
  if (done) return { state: { ...base, done: true }, feedback };
  const next = makeRound({ pool, fakes, level: nextLevel, seed: state.seed, index: rounds.length, exclude: usedWords(base) });
  return { state: { ...base, rounds: [...rounds, next] }, feedback };
}

export function currentRound(state: GridState): GridRound | null {
  const r = state.rounds[state.rounds.length - 1];
  return r && !r.yes && !state.done ? r : null;
}

export function gridEstimate(state: GridState): VocabEstimate {
  return estimateVocab(gridAnswers(state));
}

/** Build the per-level pool of two-character words from the HSK list. */
export function buildPool(words: readonly { zh: string; hsk: number }[]): WordPool {
  const pool: WordPool = {};
  for (const w of words) {
    if (!/^\p{Script=Han}{2}$/u.test(w.zh)) continue;
    (pool[String(w.hsk)] ??= []).push(w.zh);
  }
  return pool;
}
