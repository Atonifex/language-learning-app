/**
 * Judging free answers on production cards (Say It, Pattern, Register, typed cloze).
 *
 * First choice is the Feedback Engine (`judgeAnswer`, an LLM judge that accepts valid
 * variants and explains the why). If it fails or takes too long (offline, budget,
 * route not available) we fall back to the local judge, so a card is never stuck and
 * Ivan always gets right/wrong plus the model answer within a second or two.
 */
import { judgeAnswer, type JudgeRequest, type JudgeResult } from "@/lib/feedback/client";
import type { Rating, TurnFeedback } from "@/lib/schemas";
import { localJudge, usesPattern } from "./answers";

export type CardJudgement = {
  correct: boolean;
  score: number;
  suggestedRating?: Rating;
  /** One-line why, always present. */
  why: string;
  /** How a native would say it (the model answer or the engine's natural version). */
  natural: string;
  feedback?: TurnFeedback;
  source: "engine" | "local";
};

const TIMEOUT_MS = 6000;

export async function judgeCardAnswer(req: JudgeRequest & { patternText?: string }): Promise<CardJudgement> {
  const accepted = req.accepted ?? [];
  const model = accepted[0] ?? "";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res: JudgeResult = await judgeAnswer(req, ctrl.signal);
    const top = res.feedback.items[0];
    return {
      correct: res.correct,
      score: res.score,
      suggestedRating: res.suggestedRating,
      why: top?.explanation_en ?? res.feedback.praise ?? (res.correct ? "That works and sounds natural." : "Not quite what the situation needs."),
      natural: top?.natural ?? res.feedback.recast ?? model,
      feedback: res.feedback,
      source: "engine",
    };
  } catch {
    return localFallback(req.answer, accepted, req.patternText);
  } finally {
    clearTimeout(timer);
  }
}

/** Local judgement with a specific one-line why. */
export function localFallback(answer: string, accepted: string[], patternText?: string): CardJudgement {
  const model = accepted[0] ?? "";
  const j = localJudge(answer, accepted);
  if (patternText) {
    const used = usesPattern(answer, patternText);
    if (j.correct) return { correct: true, score: j.score, why: `Matches the model answer and uses ${patternText}.`, natural: model, source: "local" };
    if (used) {
      // Uses the structure but differs from the model: accept, with a nudge (offline we can't check grammar).
      return { correct: true, score: 0.7, why: `You used ${patternText}. Offline I can't check the rest, so compare with the model answer.`, natural: model, source: "local" };
    }
    return { correct: false, score: 0, why: `The answer needs the structure ${patternText}.`, natural: model, source: "local" };
  }
  if (j.correct) {
    const why = j.how === "pinyin" ? "Right word (you typed pinyin). Try the characters next time." : j.how === "contains" ? "The key part is right." : "Exactly right.";
    return { correct: true, score: j.score, why, natural: j.matched ?? model, source: "local" };
  }
  return { correct: false, score: 0, why: answer.trim() ? "That doesn't match. Compare with the model answer and say it aloud once." : "No answer given. Here's the model answer.", natural: model, source: "local" };
}
