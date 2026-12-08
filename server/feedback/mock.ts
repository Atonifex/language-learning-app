/**
 * Deterministic mock Feedback Engine. Used whenever there is no ANTHROPIC_API_KEY
 * (and always in unit tests), and designed to still teach something: it runs the
 * rule-based detectors in ./heuristics (了 misuse, 的/得, 二/两, 是…的, word order,
 * measure words, tone-slip transcripts, cutesy register…) and builds the same shapes
 * the live engine returns. Output here is RAW; engine.ts applies the shared
 * post-processing rules to mock and live results alike.
 */
import type { FeedbackItem, RegisterMeter, UpgradePriority } from "@/lib/schemas";
import type { z } from "zod";
import type { JudgeRequest, ReportRequest, TurnRequest, WeeklyRequest } from "@/lib/feedback/client";
import { normalizeZh } from "@/lib/zh/text";
import { errorSignature } from "@/lib/feedback/signature";
import { detectErrors, fixAll, mockRecast, registerMeter, similarity, specificPraise } from "./heuristics";
import { getPattern, structuresUsed } from "./patterns";
import { postProcess } from "./rules";

type Judge = z.output<typeof JudgeRequest>;
type Turn = z.output<typeof TurnRequest>;
type Report = z.output<typeof ReportRequest>;
type Weekly = z.output<typeof WeeklyRequest>;

/** Raw turn analysis (before the engine's rules). */
export type RawTurn = { understood: boolean; items: FeedbackItem[]; praise: string; recast?: string; register: RegisterMeter };

export function mockTurn(req: Pick<Turn, "text">): RawTurn {
  const text = req.text.trim();
  const items = detectErrors(text);
  return {
    understood: true,
    items,
    praise: specificPraise(text, items.some((i) => i.severity <= 2)),
    recast: mockRecast(text),
    register: registerMeter([text]),
  };
}

export type RawJudge = RawTurn & { correct: boolean; score: number; acceptable_variants: string[] };

/**
 * Mock judgement against the accepted answers. Without a model it cannot recognise a
 * free paraphrase, so mid-similarity answers are accepted only when no detector fires,
 * and the model answer is shown as a low-confidence suggestion (never an error).
 */
export function mockJudge(req: Judge): RawJudge {
  const answer = req.answer.trim();
  const base = mockTurn({ text: answer });
  const errors = base.items.filter((i) => i.severity <= 2 && i.confidence >= 0.6);
  const sev1 = errors.some((i) => i.severity === 1);
  const penalty = Math.min(0.6, errors.reduce((s, i) => s + (i.severity === 1 ? 0.45 : 0.15), 0));

  if (req.accepted.length === 0) {
    const score = Math.max(0, 1 - penalty);
    return { ...base, correct: !sev1, score, acceptable_variants: [] };
  }

  const scored = req.accepted.map((a) => ({ a, sim: similarity(normalizeZh(answer), normalizeZh(a)) })).sort((x, y) => y.sim - x.sim);
  const best = scored[0]!;
  const items = [...base.items];

  // Pattern cards: the point is to use the target structure, and any sentence that
  // does so cleanly is a right answer even when its content differs from the model
  // answer (既然你来了，就… vs 既然下雨了，就…). Similarity alone rejected these.
  if (req.targetPattern && errors.length === 0 && structuresUsed(answer).includes(req.targetPattern) && best.sim < 1) {
    items.push({
      category: "naturalness", severity: 3, confidence: 0.5, original: answer, corrected: best.a, natural: best.a,
      explanation_en: "You used the target structure correctly. Here's the model answer for comparison.", acceptable_variants: [],
    });
    return { ...base, items, correct: true, score: Math.max(0.8, best.sim), acceptable_variants: [] };
  }
  if (best.sim >= 0.75) {
    // Close but not identical, and no rule fired: likely a fine variant. Show the model
    // answer as a low-confidence suggestion only (the rules keep it from turning red).
    if (errors.length === 0 && best.sim < 1) {
      items.push({
        category: "naturalness", severity: 3, confidence: 0.5, original: answer, corrected: best.a, natural: best.a,
        explanation_en: "Looks fine. The model answer is shown for comparison.", acceptable_variants: [],
      });
    }
    return { ...base, items, correct: !sev1, score: Math.max(0, Math.min(best.sim, 1 - penalty)), acceptable_variants: [] };
  }
  if (best.sim >= 0.45 && errors.length === 0) {
    items.push({
      category: "naturalness", severity: 3, confidence: 0.5, original: answer, corrected: best.a, natural: best.a,
      explanation_en: "Your version may work; here's the model answer to compare phrasing.", acceptable_variants: [],
    });
    return { ...base, items, correct: true, score: 0.7, acceptable_variants: [] };
  }
  items.push({
    category: "comprehension", severity: 1, confidence: 0.7, original: answer, corrected: best.a, natural: best.a,
    explanation_en: "This doesn't say what the prompt asked. Compare with the model answer and try once more.", acceptable_variants: [],
  });
  return { ...base, items, understood: answer.length > 0, correct: false, score: Math.max(0, best.sim * 0.6), praise: "", acceptable_variants: [] };
}

/** Raw report: items across all turns, ranked by frequency × impact. */
export type RawReport = { items: FeedbackItem[]; didWell: string; register: RegisterMeter; structuresUsed: string[] };

export function mockReport(req: Report): RawReport {
  const texts = req.turns.map((t) => t.text.trim()).filter(Boolean);
  // Process each turn with the shared rules first so suggestions/variants are handled
  // per sentence, then aggregate: an error made 3 times outranks a one-off.
  const counts = new Map<string, { item: FeedbackItem; n: number }>();
  for (const t of texts) {
    for (const it of postProcess(detectErrors(t), { text: t, max: 6 })) {
      const key = errorSignature(it);
      const prev = counts.get(key);
      counts.set(key, { item: prev?.item ?? it, n: (prev?.n ?? 0) + 1 });
    }
  }
  const ranked = [...counts.values()].sort((a, b) => a.item.severity - b.item.severity || b.n - a.n).map((x) => x.item);

  // Fewer than 3 issues? Offer a B2 upgrade: a target pattern he did NOT use yet, shown
  // next to his longest clean line that doesn't already use a structure.
  if (ranked.length < 3) {
    const flagged = new Set(ranked.map((i) => normalizeZh(i.original)));
    const usedAll = new Set(structuresUsed(texts));
    const clean = texts.filter((t) => !flagged.has(normalizeZh(t)) && structuresUsed(t).length === 0).sort((a, b) => b.length - a.length)[0];
    const pid = [...req.targetPatterns, "zhisuoyishiyinwei", "jiranjiu", "buguandou"].find((p) => getPattern(p) && !usedAll.has(p));
    const pat = pid ? getPattern(pid) : undefined;
    if (clean && pat) {
      ranked.push({
        category: "complexity", severity: 3, confidence: 0.7, original: clean, corrected: clean, natural: fixAll(clean),
        advanced: pat.examples[0]?.zh, pattern_id: pat.id, acceptable_variants: [],
        explanation_en: `Correct as is. Next step: try ${pat.pattern} in a line like this; the B2 line shows how it sounds.`,
      });
    }
  }

  const used = structuresUsed(texts);
  const longest = [...texts].sort((a, b) => b.length - a.length)[0] ?? "";
  const firstPattern = used[0] ? getPattern(used[0]) : undefined;
  const didWell = firstPattern
    ? `You reached for ${firstPattern.pattern} on your own: 「${texts.find((t) => structuresUsed(t).includes(firstPattern.id))?.slice(0, 20) ?? ""}」.`
    : specificPraise(longest);
  return { items: ranked, didWell, register: registerMeter(texts), structuresUsed: used };
}

/** Map a processed item onto the Upgrade Report priority shape. */
export function toPriority(it: FeedbackItem): UpgradePriority {
  return {
    said: it.original,
    corrected: it.corrected,
    natural: it.natural || it.corrected,
    advanced: it.advanced,
    why: it.explanation_en,
    category: it.category,
    pattern_id: it.pattern_id,
  };
}

const ERR_LABEL = (k: string) => k.replace(/^pattern:/u, "").replace(/^sound:/u, "sound ").replace(/^(\w+):/u, "$1 ");

export function mockWeekly(req: Weekly) {
  const partner = req.partnerName || "小雨";
  const fixed = req.errorsFixed.map((e) => `${e.example} → ${e.correction ?? "fixed"}`);
  const structs = req.structuresUsed.map((id) => getPattern(id)?.pattern ?? id);
  const scores = req.accent.map((a) => a.score);
  const first = scores[0];
  const last = scores[scores.length - 1];
  let accentTrend = "Not enough recordings this week to see a trend. Two Pitch Tuner runs next week will give us one.";
  if (first !== undefined && last !== undefined && scores.length >= 2) {
    const d = Math.round(last - first);
    accentTrend = d > 0 ? `Accent score up ${d} points (${Math.round(first)} → ${Math.round(last)}).` : d < 0 ? `Accent score dipped ${-d} points (${Math.round(first)} → ${Math.round(last)}); usually tiredness, not regression.` : `Accent score steady at ${Math.round(last)}.`;
  }
  const focusSrc = [...req.errorsActive].sort((a, b) => b.count - a.count).slice(0, 3);
  const nextFocus = focusSrc.length
    ? focusSrc.map((e) => `${ERR_LABEL(e.key)}: 「${e.example.slice(0, 18)}」 → 「${(e.correction ?? "").slice(0, 18)}」`)
    : ["Push one new B2 structure into every scene: try 既然…就… and 之所以…是因为…"];
  const mins = req.minutesPracticed ? `${Math.round(req.minutesPracticed)} minutes this week` : "Another week of practice";
  const narratorIntro = fixed.length
    ? `说书人 here. ${mins}, and ${fixed.length} old habit${fixed.length > 1 ? "s" : ""} finally gave up the fight. The family in Anhui won't know what hit them.`
    : `说书人 here. ${mins}. No error retired yet, but the ones you're chasing are getting rarer; next week one of them falls.`;
  const practise = focusSrc[0]?.correction ?? "我是坐高铁来的。";
  return {
    narratorIntro,
    errorsFixed: fixed,
    newStructuresUsed: structs,
    accentTrend,
    nextFocus,
    partnerCheckPrompt: `Ask ${partner} to listen to you say 「${practise}」 and tell you, honestly, if it sounds natural.`,
  };
}
