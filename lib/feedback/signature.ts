/**
 * Error signatures: a short, stable key for "the same mistake" so the error log can
 * count recurrences across different sentences (spec 6.6: track whether each fix
 * sticks). Shared by the server (evals, mock engine) and the browser (error log), so
 * it must stay pure and dependency-light.
 *
 * Key priority:
 *  1. `pattern:<id>`  when the item names a curriculum pattern (是…的, 既然…就…),
 *  2. `sound:<id>`    for pronunciation/tone items that name a sound (half_third, n_ng),
 *  3. `<category>:<removed>><added>`  the minimal character diff between what he
 *     said and the correction, e.g. "grammar:的>得" or "word_choice:个>本". Using the
 *     diff (not the whole sentence) is what lets 跑的很快 and 说的很好 merge into one
 *     "的/得 confusion" entry.
 */
import { normalizeZh } from "@/lib/zh/text";
import type { FeedbackItem } from "@/lib/schemas";

/** Strip the common prefix and suffix of two strings; return what changed. */
export function minimalDiff(a: string, b: string): { removed: string; added: string } {
  const x = [...a];
  const y = [...b];
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let endX = x.length;
  let endY = y.length;
  while (endX > start && endY > start && x[endX - 1] === y[endY - 1]) { endX--; endY--; }
  return { removed: x.slice(start, endX).join(""), added: y.slice(start, endY).join("") };
}

export function errorSignature(item: Pick<FeedbackItem, "category" | "original" | "corrected" | "pattern_id" | "sound">): string {
  if (item.pattern_id) return `pattern:${item.pattern_id}`;
  if (item.sound) return `sound:${item.sound}`;
  const { removed, added } = minimalDiff(normalizeZh(item.original), normalizeZh(item.corrected));
  // Long diffs are whole-sentence rewrites; keep the key short so it stays a key.
  const sig = `${removed.slice(0, 8)}>${added.slice(0, 8)}`;
  return `${item.category}:${sig === ">" ? normalizeZh(item.original).slice(0, 12) : sig}`;
}

/** Pattern ids and sound ids get their own namespaces so callers can record successes. */
export const patternKey = (id: string) => `pattern:${id}`;
export const soundKey = (id: string) => `sound:${id}`;

/** Items the engine downgraded to a suggestion (confidence < 0.6) start with this prefix. */
export const SUGGESTION_PREFIX = "Suggestion:";
export const REGISTER_PREFIX = "Register note:";

export function isSuggestion(item: Pick<FeedbackItem, "explanation_en">): boolean {
  return item.explanation_en.startsWith(SUGGESTION_PREFIX);
}

export function isRegisterNote(item: Pick<FeedbackItem, "category">): boolean {
  return item.category === "register";
}

/**
 * Does this item count as an error worth logging? Real errors (severity 1-2) and
 * register notes do; upgrades (severity 3) and low-confidence suggestions do not,
 * because logging them would fill the weak-point list with things he did right.
 */
export function isLoggable(item: Pick<FeedbackItem, "severity" | "category" | "explanation_en">): boolean {
  if (isSuggestion(item)) return false;
  return item.severity <= 2 || isRegisterNote(item);
}
