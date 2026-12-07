/**
 * Post-processing rules for every Feedback Engine result (spec 6.6 "Rules"). These run
 * in code on BOTH live (Claude) and mock output, so the guarantees hold no matter what
 * the model returns:
 *
 *  1. Never flag valid variants: if the correction is the same text after
 *     normalisation, or his wording is listed as acceptable, the item is dropped.
 *  2. Register lens: cutesy / feminine-coded forms (人家, 啦~, 哒, 嗯嗯, 吃饭饭, 么么哒…)
 *     become register notes (severity 3, category "register"), never errors. Items that
 *     only "correct" 吧/啊/呢/嘛 are dropped: everyone uses those.
 *  3. Never invent errors: confidence < 0.6 → shown as a suggestion (severity 3,
 *     category naturalness, "Suggestion:" prefix) so it can never turn a chip red.
 *     An item whose `original` is not in what he said gets its confidence halved first.
 *  4. Rank by impact (severity 1 meaning-breaking > 2 unnatural > 3 upgrade), dedupe
 *     by error signature, cap at 3.
 *  5. explanation_en ≤ 25 words.
 *  6. Praise must be specific; generic praise is replaced by an observation.
 *
 * Pure functions with no server-only imports, so unit tests and evals call them directly.
 */
import type { ChipVerdict, FeedbackItem } from "@/lib/schemas";
import { normalizeZh } from "@/lib/zh/text";
import { REGISTER_PREFIX, SUGGESTION_PREFIX, errorSignature, isSuggestion, minimalDiff } from "@/lib/feedback/signature";

export const MAX_ITEMS = 3;
export const MAX_EXPLANATION_WORDS = 25;
export const CONFIDENCE_THRESHOLD = 0.6;

/** Forms the register lens treats as register notes (spec 6.8 "Reduce"). */
export const CUTESY_MARKERS = /人家|啦[~～]+|啦{2,}|哒|嗯嗯|饭饭|觉觉|澡澡|水水|肉肉|果果|么么|宝宝|好滴|好嘞[~～]|讨厌[~～]/gu;
const KEEP_PARTICLES = /[吧啊呢嘛]/gu;

const markers = (s: string) => new Set(s.match(CUTESY_MARKERS) ?? []);

/** Truncate to `max` whitespace-separated words, adding an ellipsis when cut. */
export function truncateWords(text: string, max = MAX_EXPLANATION_WORDS): string {
  const words = text.trim().split(/\s+/u).filter(Boolean);
  if (words.length <= max) return text.trim();
  return `${words.slice(0, max).join(" ").replace(/[,;:.]+$/u, "")}…`;
}

const same = (a: string, b: string) => normalizeZh(a) === normalizeZh(b);

/** Rule 1: the item "corrects" something that was already fine. */
export function isValidVariant(item: FeedbackItem): boolean {
  if (item.acceptable_variants.some((v) => same(v, item.original))) return true;
  if (!same(item.corrected, item.original)) return false;
  // An upgrade may keep his sentence as "corrected" and put the B2 version in
  // `advanced`; that still teaches something, so keep it.
  return !(item.severity === 3 && item.advanced && !same(item.advanced, item.original));
}

/** Rule 2a: the correction only adds/removes 吧/啊/呢/嘛 (never a real issue). */
export function onlyKeepParticles(item: FeedbackItem): boolean {
  const { removed, added } = minimalDiff(normalizeZh(item.original), normalizeZh(item.corrected));
  const rest = (removed + added).replace(KEEP_PARTICLES, "");
  return (removed + added).length > 0 && rest.length === 0;
}

/** Rule 2b: turn cutesy-form corrections into register notes. */
export function applyRegisterLens(item: FeedbackItem): FeedbackItem {
  const removedMarkers = [...markers(item.original)].filter((m) => !markers(item.corrected).has(m));
  const isRegister = item.category === "register" || removedMarkers.length > 0;
  if (!isRegister) return item;
  const body = item.explanation_en.replace(new RegExp(`^(${REGISTER_PREFIX}|${SUGGESTION_PREFIX})\\s*`, "u"), "");
  return { ...item, category: "register", severity: 3, explanation_en: `${REGISTER_PREFIX} ${body}` };
}

/** Rule 3: low confidence → suggestion, never an error. */
export function applyConfidence(item: FeedbackItem): FeedbackItem {
  if (item.confidence >= CONFIDENCE_THRESHOLD) return item;
  if (item.category === "register") return { ...item, severity: 3 };
  if (isSuggestion(item)) return { ...item, severity: 3, category: "naturalness" };
  return { ...item, severity: 3, category: "naturalness", explanation_en: `${SUGGESTION_PREFIX} ${item.explanation_en}` };
}

/** Within a severity, register notes outrank stylistic upgrades for this learner (spec 6.8 goal). */
const CATEGORY_ORDER: Record<string, number> = {
  comprehension: 0, tone: 1, grammar: 2, word_choice: 3, pronunciation: 4, register: 5, fluency: 6, naturalness: 7, complexity: 8,
};

export function rankItems(items: FeedbackItem[]): FeedbackItem[] {
  return [...items].sort(
    (a, b) => a.severity - b.severity || (CATEGORY_ORDER[a.category] ?? 9) - (CATEGORY_ORDER[b.category] ?? 9) || b.confidence - a.confidence,
  );
}

export type PostProcessOptions = { text?: string; max?: number };

/** The full pipeline. Order matters: lens and confidence before ranking and capping. */
export function postProcess(items: FeedbackItem[], opts: PostProcessOptions = {}): FeedbackItem[] {
  const said = opts.text ? normalizeZh(opts.text) : "";
  const out: FeedbackItem[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    let it: FeedbackItem = { ...raw, acceptable_variants: raw.acceptable_variants ?? [], explanation_en: raw.explanation_en.trim() };
    if (!it.original.trim() || isValidVariant(it)) continue;
    if (onlyKeepParticles(it)) continue;
    // "Never invent errors": quoting words he never said is a red flag for hallucination.
    if (said && /\p{Script=Han}/u.test(it.original) && !said.includes(normalizeZh(it.original))) {
      it = { ...it, confidence: Math.round(it.confidence * 50) / 100 };
    }
    it = applyRegisterLens(it);
    it = applyConfidence(it);
    it = { ...it, explanation_en: truncateWords(it.explanation_en) };
    const sig = errorSignature(it);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(it);
  }
  return rankItems(out).slice(0, opts.max ?? MAX_ITEMS);
}

/**
 * Chip colour from the processed items: red = meaning-breaking or not understood,
 * amber = understandable but there's a better way (incl. register notes),
 * green = natural (upgrades and suggestions alone keep it green).
 */
export function verdictFor(items: FeedbackItem[], understood = true): ChipVerdict {
  if (!understood || items.some((i) => i.severity === 1)) return "red";
  if (items.some((i) => i.severity === 2 || i.category === "register")) return "amber";
  return "green";
}

const GENERIC = /^(good|great|nice|well done|excellent|perfect|awesome|amazing|fantastic|wonderful|brilliant|keep it up|keep going|not bad|very good|good job|great job|nice job|nice work|great work|good work|good effort|great effort|nice try|correct|bravo|super)\b/iu;

/** Specific praise names something he said (Chinese text or a quote) and isn't a stock phrase. */
export function isGenericPraise(praise: string | undefined): boolean {
  const p = (praise ?? "").trim();
  if (!p) return true;
  const mentionsSomething = /\p{Script=Han}/u.test(p) || /["“”「」'‘’]/u.test(p);
  if (!mentionsSomething) return true;
  // "Good job! 很好" is still generic: strip the stock opener and see if anything specific is left.
  const rest = p.replace(GENERIC, "").replace(/^[\s!.,:;—-]+/u, "");
  return rest.replace(/[很好棒对真不错！!。.\s]/gu, "").length < 4;
}

export function ensureSpecificPraise(praise: string | undefined, fallback: () => string): string {
  return isGenericPraise(praise) ? fallback() : truncateWords(praise!.trim(), 30);
}

/** FSRS rating suggestion: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export function suggestedRating(correct: boolean, score: number, responseMs?: number): 1 | 2 | 3 | 4 {
  if (!correct) return 1;
  if (score < 0.8) return 2;
  if (responseMs !== undefined && responseMs > 15_000) return 2;
  if (score >= 0.95 && responseMs !== undefined && responseMs < 5_000) return 4;
  return 3;
}
