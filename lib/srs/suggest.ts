/**
 * Rating suggestion (spec 6.3 "the app suggests Again, Hard, Good or Easy from
 * correctness and response time; one tap overrides").
 *
 * Why suggest instead of auto-grade: self-rating is noisy (people over-rate), and
 * response time is a strong signal of retrieval fluency, but only Ivan knows if he
 * guessed. So we pre-select a rating and let one tap change it.
 *
 * Thresholds differ by card type: recognising a word takes ~2 s, producing a sentence
 * with a target pattern takes 10+ s even when fluent.
 */
import type { CardType, Rating } from "@/lib/schemas";

/** [fastMs, slowMs]: ≤ fast → Easy, ≤ slow → Good, otherwise Hard. */
export const TIME_THRESHOLDS: Record<CardType, readonly [number, number]> = {
  recognition: [2500, 8000],
  listening: [4000, 10000],
  cloze: [4500, 12000],
  tone: [4000, 10000],
  fast_speech: [7000, 18000],
  register: [8000, 20000],
  pattern: [10000, 25000],
  say_it: [7000, 18000],
};

export type SuggestInput = {
  correct: boolean;
  responseMs: number;
  cardType: CardType;
  /** Optional 0..1 quality from the judge (1 = native-like). */
  score?: number;
  /** Any help used (hint, replay audio more than twice, pinyin peek). */
  helped?: boolean;
};

export function suggestRating(i: SuggestInput): Rating {
  if (!i.correct) return 1;
  const [fast, slow] = TIME_THRESHOLDS[i.cardType];
  let r: Rating = i.responseMs <= fast ? 4 : i.responseMs <= slow ? 3 : 2;
  // An accepted-but-clunky answer (understandable, not natural) is at best Good,
  // and a barely-acceptable one is Hard.
  if (i.score !== undefined) {
    if (i.score < 0.7) r = 2;
    else if (i.score < 0.85 && r === 4) r = 3;
  }
  if (i.helped && r > 2) r = 2;
  return r;
}

export const RATING_LABELS: Record<Rating, string> = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };
