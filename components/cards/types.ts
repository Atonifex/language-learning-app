/**
 * Contract between the review session and the card fronts. Each front asks its
 * question, checks the answer (locally within a few ms for taps; via the Feedback
 * Engine for free answers) and reports an `Answer`. The session then shows feedback,
 * the card back and the rating bar.
 */
import type { Rating } from "@/lib/schemas";
import type { Distractor, SessionItem } from "@/lib/srs/queue";

export type Answer = {
  correct: boolean;
  responseMs: number;
  /** 0..1 quality from a judge (free answers only). */
  score?: number;
  /** One-line why, always present. */
  why: string;
  /** The correct answer (Chinese) and its meaning. */
  expected: string;
  expectedEn?: string;
  /** How a native would say it, if different from `expected`. */
  natural?: string;
  given?: string;
  helped?: boolean;
  /** A rating suggested by the judge, overriding the time-based suggestion. */
  suggested?: Rating;
};

export type FrontProps = {
  item: SessionItem;
  pool: Distractor[];
  startedAt: number;
  answered: boolean;
  onAnswer: (a: Answer) => void;
};
