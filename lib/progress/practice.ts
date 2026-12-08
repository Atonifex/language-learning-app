/**
 * Every line Ivan says (story speak beats, live-scene lines, Free Talk, Say It and
 * pattern cards, speaking games) goes through `recordSpokenLine`, which does three jobs
 * in one place so no surface can forget one:
 *
 *  1. saves an `attempts` row (synced to Supabase through localWrite), so Partner Mode
 *     has his real conversation to rate and Progress has a record over weeks; a
 *     recording, when there is one, is stored locally in db().audio under the
 *     attempt's `audioKey`;
 *  2. credits correct uses of curriculum structures to the error log
 *     (recordPatternSuccesses), so a fixed 是…的 habit can move active → improving →
 *     fixed from ordinary conversation, not only from drills;
 *  3. logs structures he used *on his own* (not the one a prompt asked for) in a small
 *     kv log, which the end screen ("new structures you used") and the learner-model
 *     update ("structures you use on your own") read.
 *
 * `creditStructures` and `lineScores` are pure and unit-tested.
 */
import { db, kvGet, kvSet, localWrite, newId, type Attempt } from "@/lib/local/db";
import type { FeedbackItem, TurnFeedback } from "@/lib/schemas";
import { recordPatternSuccesses } from "@/lib/feedback/error-log";
import { isLoggable } from "@/lib/feedback/signature";
import { detectStructures } from "@/lib/feedback/structures";
import { normalizeZh } from "@/lib/zh/text";

export type StructureUse = { id: string; at: string; context: Attempt["context"] };

const USES_KEY = "structureUses";
const MAX_USES = 500;

/** Structures he used on his own, oldest first (bounded log in kv). */
export function structureUses(): Promise<StructureUse[]> {
  return kvGet<StructureUse[]>(USES_KEY, []);
}

/**
 * Which detected structures count as correct uses, and which count as "on his own".
 * - A structure the feedback flagged as an error (pattern_id on a real error item) is
 *   not a success, even if the words are there.
 * - A line the judge rejected credits nothing: a broken sentence that happens to
 *   contain 既然 is not evidence the habit is fixed.
 * - Structures the prompt asked for still count as correct uses (they move the fix),
 *   but not as "on his own".
 */
export function creditStructures(detected: readonly string[], o: { flagged?: readonly FeedbackItem[]; accepted?: boolean; prompted?: readonly (string | undefined)[] } = {}): { successes: string[]; own: string[] } {
  if (o.accepted === false) return { successes: [], own: [] };
  const flagged = new Set((o.flagged ?? []).filter(isLoggable).map((i) => i.pattern_id).filter((x): x is string => !!x));
  const prompted = new Set((o.prompted ?? []).filter((x): x is string => !!x));
  const successes = [...new Set(detected)].filter((id) => !flagged.has(id));
  return { successes, own: successes.filter((id) => !prompted.has(id)) };
}

const VERDICT_SCORE = { green: 1, amber: 0.6, red: 0.2 } as const;

/**
 * Numbers saved on the attempt, read later by the learner-model update. Keys are
 * deliberately distinct from the accent keys (overall/accuracy/accent) so these lines
 * never show up in the accent trend.
 */
export function lineScores(text: string, o: { score?: number; feedback?: Pick<TurnFeedback, "verdict" | "items"> | null; structures: number }): Record<string, number> {
  const s: Record<string, number> = { chars: [...normalizeZh(text)].filter((c) => /\p{Script=Han}/u.test(c)).length, structures: o.structures };
  if (typeof o.score === "number") s.quality = Math.max(0, Math.min(1, o.score));
  else if (o.feedback) s.quality = VERDICT_SCORE[o.feedback.verdict];
  const real = (o.feedback?.items ?? []).filter(isLoggable);
  if (o.feedback) {
    s.registerIssue = real.some((i) => i.category === "register") ? 1 : 0;
    s.grammarIssue = real.some((i) => i.category === "grammar" || i.category === "word_choice") ? 1 : 0;
  }
  return s;
}

export type SpokenLine = {
  context: Attempt["context"];
  /** What he was answering: the prompt, the scene goal or the other person's line. */
  prompt: string;
  text: string;
  ref?: string;
  /** Judge score 0..1 when a judge ran (speak beats, cards). */
  score?: number;
  /** Turn feedback when it ran (chips); its error items block structure credit. */
  feedback?: Pick<TurnFeedback, "verdict" | "items"> | null;
  /** False when the judge rejected the line. Default: accepted unless the verdict is red. */
  accepted?: boolean;
  /** Pattern ids the prompt asked for (credited as successes, not as "on his own"). */
  prompted?: (string | undefined)[];
  /** Pattern ids credited elsewhere for this answer (a card's own pattern is credited on rating), so not twice. */
  alreadyCredited?: (string | undefined)[];
  /** True when the line came from the mic (transcript) rather than typing. */
  spoken?: boolean;
  audio?: Blob | null;
  now?: Date;
};

/**
 * Save the attempt and credit structures. Best effort: callers fire and forget, and a
 * storage error never reaches the learner (a lost row costs much less than a broken
 * scene).
 */
export async function recordSpokenLine(l: SpokenLine): Promise<{ attempt: Attempt; successes: string[]; own: string[] }> {
  const now = l.now ?? new Date();
  const text = l.text.trim().slice(0, 500);
  const accepted = l.accepted ?? (l.feedback ? l.feedback.verdict !== "red" : true);
  const skip = new Set(l.alreadyCredited ?? []);
  const { successes, own } = creditStructures(detectStructures(text).filter((id) => !skip.has(id)), { flagged: l.feedback?.items, accepted, prompted: l.prompted });
  const id = newId("att");
  let audioKey: string | undefined;
  if (l.audio && l.audio.size > 0) {
    audioKey = `attempt:${id}`;
    await db().audio.put({ key: audioKey, blob: l.audio, mime: l.audio.type || "audio/wav", createdAt: now.toISOString() });
  }
  const attempt: Attempt = {
    id,
    context: l.context,
    prompt: l.prompt.slice(0, 500),
    responseText: text,
    transcript: l.spoken ? text : undefined,
    audioKey,
    scores: lineScores(text, { score: l.score, feedback: l.feedback, structures: successes.length }),
    ref: l.ref,
    createdAt: now.toISOString(),
  };
  await localWrite("attempts", attempt as unknown as Record<string, unknown>);
  if (successes.length) await recordPatternSuccesses(successes, now);
  if (own.length) {
    const prev = await structureUses();
    await kvSet(USES_KEY, [...prev, ...own.map((id) => ({ id, at: now.toISOString(), context: l.context }))].slice(-MAX_USES));
  }
  return { attempt, successes, own };
}

/** Fire-and-forget wrapper for UI code: never throws, never blocks the answer. */
export function logSpokenLine(l: SpokenLine): void {
  void recordSpokenLine(l).catch(() => undefined);
}
