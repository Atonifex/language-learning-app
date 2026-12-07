/**
 * Feedback calls for stories and games, with an offline fallback.
 *
 * The Feedback Engine (lib/feedback/client.ts → /api/feedback/*) is the source of
 * truth. These wrappers only add a local fallback for when the engine is unreachable
 * (offline on the subway, budget spent, route not deployed): a transparent comparison
 * with the model answers, phrased as a suggestion (confidence < 0.6) so it never
 * pretends to be a real error diagnosis. Ivan still sees the native version and a why.
 */
import { getTurnFeedback, getUpgradeReport, judgeAnswer, type JudgeRequest, type JudgeResult, type ReportRequest, type TurnRequest } from "@/lib/feedback/client";
import type { TurnFeedback, UpgradeReport } from "@/lib/schemas";
import { normalizeZh } from "@/lib/zh/text";

function grams(s: string): Set<string> {
  const chars = [...normalizeZh(s.toLowerCase())];
  const out = new Set<string>();
  if (chars.length === 1) out.add(chars[0]!);
  for (let i = 0; i < chars.length - 1; i++) out.add(chars[i]! + chars[i + 1]!);
  return out;
}

/** Bigram Jaccard similarity 0..1 (works for Chinese and Spanish alike). */
export function similarity(a: string, b: string): number {
  const ga = grams(a);
  const gb = grams(b);
  if (ga.size === 0 || gb.size === 0) return 0;
  let inter = 0;
  for (const g of ga) if (gb.has(g)) inter++;
  return inter / (ga.size + gb.size - inter);
}

/** Longest shared chunk (≥ 2 chars) between the answer and a model, for specific praise. */
export function sharedChunk(a: string, b: string): string | undefined {
  const x = normalizeZh(a);
  const y = normalizeZh(b);
  let best = "";
  for (let i = 0; i < x.length; i++) for (let j = i + 2; j <= x.length; j++) {
    const sub = x.slice(i, j);
    if (sub.length > best.length && y.includes(sub)) best = sub;
  }
  return best.length >= 2 ? best : undefined;
}

export function localJudge(req: JudgeRequest): JudgeResult {
  const accepted = req.accepted ?? [];
  const ranked = accepted.map((m) => ({ m, s: similarity(req.answer, m) })).sort((p, q) => q.s - p.s);
  const best = ranked[0];
  const sim = best?.s ?? 0;
  const length = [...normalizeZh(req.answer)].length;
  const score = sim >= 0.8 ? 0.95 : sim >= 0.5 ? 0.8 : sim >= 0.25 ? 0.65 : length >= 6 ? 0.55 : 0.3;
  const verdict: TurnFeedback["verdict"] = score >= 0.8 ? "green" : score >= 0.55 ? "amber" : "red";
  const chunk = best ? sharedChunk(req.answer, best.m) : undefined;
  const feedback: TurnFeedback = {
    verdict,
    understood: score >= 0.55,
    items: best && score < 0.8 ? [{
      category: length < 6 ? "complexity" : "naturalness",
      severity: 3,
      original: req.answer,
      corrected: best.m,
      natural: best.m,
      explanation_en: length < 6 ? "Offline check: say a full sentence, the scene needs more than a word or two." : "Offline check: here is how a native speaker would put it. Compare the two.",
      confidence: 0.5,
      acceptable_variants: ranked.slice(1, 3).map((r) => r.m),
    }] : [],
    praise: chunk ? `Nice: 「${chunk}」 is exactly how a native would say it.` : undefined,
    recast: best?.m,
  };
  return { correct: score >= 0.6, score, suggestedRating: score >= 0.9 ? 4 : score >= 0.75 ? 3 : score >= 0.55 ? 2 : 1, feedback, mock: true };
}

export async function safeJudge(req: JudgeRequest): Promise<JudgeResult> {
  try {
    return await judgeAnswer(req);
  } catch {
    return localJudge(req);
  }
}

export async function safeTurn(req: TurnRequest, signal?: AbortSignal): Promise<TurnFeedback & { mock?: boolean }> {
  try {
    return await getTurnFeedback(req, signal);
  } catch {
    const len = [...normalizeZh(req.text)].length;
    const cutesy = /人家|啦~|哒|嘛~/.test(req.text);
    return {
      verdict: cutesy ? "amber" : len >= 4 ? "green" : "amber",
      understood: len >= 2,
      items: cutesy ? [{ category: "register", severity: 3, original: req.text, corrected: req.text.replace(/人家/g, "我").replace(/[~～]/g, ""), natural: req.text.replace(/人家/g, "我").replace(/[~～]/g, ""), explanation_en: "Register note: 人家 and drawn-out 啦~ sound cute and soft; men usually say 我 and keep particles short.", confidence: 0.7, acceptable_variants: [] }] : [],
      praise: len >= 10 ? "A full, flowing sentence: that's the production practice that counts." : undefined,
      mock: true,
    };
  }
}

export async function safeReport(req: ReportRequest): Promise<UpgradeReport & { mock?: boolean }> {
  try {
    return await getUpgradeReport(req);
  } catch {
    const turns = req.turns.map((t) => t.text).filter(Boolean);
    const longest = [...turns].sort((a, b) => b.length - a.length)[0] ?? "";
    const short = turns.filter((t) => [...normalizeZh(t)].length < 8).slice(0, 3);
    return {
      priorities: short.map((t) => ({
        said: t,
        corrected: t,
        natural: t,
        why: "Offline report: this line was short. Next time, add a reason or a detail (因为…, 毕竟…) to stretch it into a full sentence.",
        category: "complexity" as const,
      })),
      didWell: longest ? `Your longest line, 「${longest}」, carried the scene on its own.` : "You showed up and tried every turn.",
      structuresUsed: [],
      mock: true,
    };
  }
}
