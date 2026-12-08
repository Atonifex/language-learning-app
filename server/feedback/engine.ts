/**
 * The Feedback Engine (spec 6.6): one service behind all five feedback layers.
 *
 *   judge(req)   micro layer: is this answer acceptable? (cards, games, speak beats)
 *   turn(req)    turn layer: chips + specific praise + in-character recast, < 3 s
 *   report(req)  Upgrade Report: top 3 priorities across a scene, strong tier
 *   weekly(req)  Weekly Report in the Narrator's voice from aggregates
 *
 * (Pronunciation, layer 3, is scored by server/speech/azure.ts; its tip and items use
 * the same FeedbackItem schema.)
 *
 * Every path, live or mock, goes through the same post-processing in ./rules, so the
 * product rules (rank, cap 3, confidence → suggestion, variants, register lens, 25-word
 * explanations, specific praise) hold even when the model misbehaves.
 *
 * Latency: judge tries a no-AI fast path first (normalised exact match, then a
 * particle-insensitive match). Turn uses the fast tier at low effort with a compact
 * prompt; the static system prompt + pattern list are sent as cacheable context.
 */
import "server-only";
import { z } from "zod";
import { FeedbackItem, RegisterMeter, type UpgradePriority } from "@/lib/schemas";
import { JudgeRequest, ReportRequest, TurnRequest, WeeklyRequest, type JudgeResult } from "@/lib/feedback/client";
import { normalizeZh } from "@/lib/zh/text";
import { generateJson } from "../ai/text";
import { BudgetExceededError } from "../ai/budget";
import { JUDGE_SYSTEM, REPORT_SYSTEM, TURN_SYSTEM, WEEKLY_SYSTEM } from "./prompts";
import { feedbackCacheableContext, getPattern, isPatternId, structuresUsed } from "./patterns";
import { mockJudge, mockReport, mockTurn, mockWeekly, toPriority } from "./mock";
import { registerMeter, specificPraise } from "./heuristics";
import { ensureSpecificPraise, postProcess, suggestedRating, verdictFor } from "./rules";

type JudgeIn = z.input<typeof JudgeRequest>;
type TurnIn = z.input<typeof TurnRequest>;
type ReportIn = z.input<typeof ReportRequest>;
type WeeklyIn = z.input<typeof WeeklyRequest>;

// ---------------------------------------------------------------------------
// Model output schemas (what we ask Claude for; looser than the public contract,
// e.g. up to 6 items, because the code ranks and caps afterwards).
// ---------------------------------------------------------------------------

const TurnLLM = z.object({
  understood: z.boolean(),
  items: z.array(FeedbackItem).max(6),
  praise: z.string(),
  recast: z.string().optional(),
  register: RegisterMeter.optional(),
});

const JudgeLLM = TurnLLM.extend({
  correct: z.boolean(),
  score: z.number().min(0).max(1),
  acceptable_variants: z.array(z.string()).max(8).default([]),
});

const ReportLLM = z.object({
  items: z.array(FeedbackItem).max(6),
  didWell: z.string(),
  register: RegisterMeter.optional(),
  structuresUsed: z.array(z.string()).max(20).default([]),
});

const WeeklyLLM = z.object({
  narratorIntro: z.string(),
  errorsFixed: z.array(z.string()).max(20),
  newStructuresUsed: z.array(z.string()).max(20),
  accentTrend: z.string(),
  nextFocus: z.array(z.string()).max(3),
  partnerCheckPrompt: z.string(),
});

/**
 * Live calls fall back to the mock on provider errors (network, overload), so a scene
 * never loses its feedback. Budget exhaustion is NOT swallowed: the route turns it
 * into a 402 so the client can switch to offline practice and tell him why.
 */
async function live<T>(run: () => Promise<{ data: T; mock: boolean }>, fallback: () => T): Promise<{ data: T; mock: boolean }> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof BudgetExceededError) throw err;
    console.error("[feedback] live call failed, using mock:", err instanceof Error ? err.message : "unknown");
    return { data: fallback(), mock: true };
  }
}

const patternLine = (ids: string[]) =>
  ids.map((id) => { const p = getPattern(id); return p ? `${id} (${p.pattern})` : id; }).join(", ") || "none";

// ---------------------------------------------------------------------------
// judge
// ---------------------------------------------------------------------------

/** Particles and fillers that don't change whether an answer is right. */
const SOFT_CHARS = /[了啊吧呢嘛呀哦哈啦嗯]/gu;

/**
 * No-AI fast path (< 1 ms): exact match after normalisation, then a match that ignores
 * sentence-final particles. Anything else needs judgement (a one-character difference
 * can be 买 vs 卖), so it goes to the model or the rule-based mock.
 */
export function fastJudge(req: z.output<typeof JudgeRequest>): JudgeResult | null {
  const ans = normalizeZh(req.answer);
  if (!ans) return null;
  for (const acc of req.accepted) {
    const a = normalizeZh(acc);
    if (!a) continue;
    const exact = a === ans;
    const soft = !exact && a.replace(SOFT_CHARS, "") === ans.replace(SOFT_CHARS, "") && ans.replace(SOFT_CHARS, "").length > 0;
    if (!exact && !soft) continue;
    const score = exact ? 1 : 0.95;
    return {
      correct: true,
      score,
      suggestedRating: suggestedRating(true, score, req.responseMs),
      feedback: {
        verdict: "green",
        understood: true,
        items: [],
        praise: exact ? `Spot on: 「${req.answer.trim().slice(0, 24)}」 is exactly how a native would put it.` : `Right: 「${req.answer.trim().slice(0, 24)}」 matches the model answer; the particles are your choice.`,
        register: registerMeter([req.answer]),
      },
      mock: false,
    };
  }
  return null;
}

export async function judge(input: JudgeIn): Promise<JudgeResult> {
  const req = JudgeRequest.parse(input);
  const fast = fastJudge(req);
  if (fast) return fast;

  const res = await live(
    () =>
      generateJson({
        task: "feedback.judge",
        schema: JudgeLLM,
        tier: "fast",
        effort: "low",
        maxTokens: 900,
        system: JUDGE_SYSTEM,
        cacheableContext: feedbackCacheableContext(),
        prompt: [
          `Context: ${req.context}`,
          `Prompt: ${req.prompt}`,
          `Model answers: ${req.accepted.join(" | ") || "none given"}`,
          `Target pattern: ${req.targetPattern ? patternLine([req.targetPattern]) : "none"}`,
          `His answer: ${req.answer}`,
        ].join("\n"),
        mock: () => mockJudge(req),
      }),
    () => mockJudge(req),
  );

  const raw = res.data;
  // A model answer can never be "corrected" into something else: treat accepted
  // answers and the model's own variants as valid variants for every item.
  // (Checked here rather than merged into each item, so the UI's "Also fine" list
  // doesn't show the correction itself.)
  const variants = new Set([...req.accepted, ...raw.acceptable_variants].map(normalizeZh));
  const kept = raw.items.filter((i) => !variants.has(normalizeZh(i.original)));
  const items = postProcess(kept, { text: req.answer });
  const sev1 = items.some((i) => i.severity === 1);
  // Code has the last word on correctness: a meaning-breaking item cannot be "correct".
  const correct = raw.correct && !sev1;
  const score = Math.max(0, Math.min(1, correct ? raw.score : Math.min(raw.score, 0.59)));
  return {
    correct,
    score,
    suggestedRating: suggestedRating(correct, score, req.responseMs),
    feedback: {
      verdict: verdictFor(items, raw.understood && (correct || items.length > 0)),
      understood: raw.understood,
      items,
      praise: correct || raw.praise ? ensureSpecificPraise(raw.praise, () => specificPraise(req.answer, items.some((i) => i.severity <= 2))) : undefined,
      recast: raw.recast || undefined,
      register: raw.register ?? registerMeter([req.answer]),
    },
    mock: res.mock,
  };
}

// ---------------------------------------------------------------------------
// turn
// ---------------------------------------------------------------------------

export async function turn(input: TurnIn) {
  const req = TurnRequest.parse(input);
  const res = await live(
    () =>
      generateJson({
        task: "feedback.turn",
        schema: TurnLLM,
        tier: "fast",
        effort: "low",
        maxTokens: 900,
        system: TURN_SYSTEM,
        cacheableContext: feedbackCacheableContext(),
        prompt: [
          `Context: ${req.context}`,
          req.situation ? `Situation: ${req.situation}` : "",
          req.character ? `Talking to: ${req.character}` : "",
          `Target patterns: ${patternLine(req.targetPatterns)}`,
          `His line: ${req.text}`,
        ].filter(Boolean).join("\n"),
        mock: () => mockTurn(req),
      }),
    () => mockTurn(req),
  );
  const raw = res.data;
  const items = postProcess(raw.items, { text: req.text });
  return {
    verdict: verdictFor(items, raw.understood),
    understood: raw.understood,
    items,
    praise: ensureSpecificPraise(raw.praise, () => specificPraise(req.text, items.some((i) => i.severity <= 2))),
    recast: raw.recast || undefined,
    register: raw.register ?? registerMeter([req.text]),
    mock: res.mock,
  };
}

// ---------------------------------------------------------------------------
// report (Upgrade Report)
// ---------------------------------------------------------------------------

export async function report(input: ReportIn) {
  const req = ReportRequest.parse(input);
  const texts = req.turns.map((t) => t.text);
  const res = await live(
    () =>
      generateJson({
        task: "feedback.report",
        schema: ReportLLM,
        tier: "strong",
        effort: "medium",
        maxTokens: 2500,
        system: REPORT_SYSTEM,
        cacheableContext: feedbackCacheableContext(),
        prompt: [
          `Context: ${req.context}`,
          `Target patterns: ${patternLine(req.targetPatterns)}`,
          "His lines:",
          ...req.turns.map((t, i) => `${i + 1}. ${t.text}${t.situation ? `   (situation: ${t.situation})` : ""}`),
        ].join("\n"),
        mock: () => mockReport(req),
      }),
    () => mockReport(req),
  );
  const raw = res.data;
  // No single `text` to check quotes against: pass all lines joined.
  const items = postProcess(raw.items, { text: texts.join("\n") });
  const priorities: UpgradePriority[] = items.map(toPriority);
  const used = [...new Set([...raw.structuresUsed.filter(isPatternId), ...structuresUsed(texts)])];
  return {
    priorities,
    didWell: ensureSpecificPraise(raw.didWell, () => specificPraise([...texts].sort((a, b) => b.length - a.length)[0] ?? "")),
    register: raw.register ?? registerMeter(texts),
    structuresUsed: used,
    mock: res.mock,
  };
}

// ---------------------------------------------------------------------------
// weekly
// ---------------------------------------------------------------------------

export async function weekly(input: WeeklyIn) {
  const req = WeeklyRequest.parse(input);
  const res = await live(
    () =>
      generateJson({
        task: "feedback.weekly",
        schema: WeeklyLLM,
        tier: "strong",
        effort: "medium",
        maxTokens: 1500,
        system: WEEKLY_SYSTEM,
        prompt: `Week of ${req.weekOf}. Data (JSON):\n${JSON.stringify({ ...req, structuresUsed: req.structuresUsed.map((id) => getPattern(id)?.pattern ?? id) })}`,
        mock: () => mockWeekly(req),
      }),
    () => mockWeekly(req),
  );
  return { ...res.data, nextFocus: res.data.nextFocus.slice(0, 3), mock: res.mock };
}
