/**
 * Persistence for Accent Lab results:
 *  - attempts table: one row per scored attempt, with the score parts the weekly
 *    accent trend reads (lib/accent/score.ts),
 *  - feedback table: the pronunciation result shown, so the Weekly Report can cite it,
 *  - error log: per drill target ("sound:half_third"), counting errors and correct
 *    uses so items move active → improving → fixed,
 *  - the speaker's pitch baseline (running median Hz) that makes "high" and "low"
 *    meaningful even on one-syllable words.
 *
 * Error-log entries go through the shared lib/feedback/error-log.ts (recordFeedback /
 * recordSuccess), keyed `sound:<drill target>` (lib/feedback/signature.ts soundKey),
 * so the Feedback Engine, the Weekly Report and the Daily 15 planner all see them.
 */
import { db, kvGet, kvSet, localWrite, newId, type Attempt } from "@/lib/local/db";
import type { ErrorLogEntry, FeedbackItem, PronunciationResult } from "@/lib/schemas";
import { soundKey } from "@/lib/feedback/signature";
import { recordFeedback, recordSuccess } from "@/lib/feedback/error-log";
import type { AttemptAnalysis } from "./analyze";

const SOUND_TARGETS = new Set(["u_umlaut", "n_ng", "aspiration", "e_vowel", "apical_i"]);

/** Log one accent error as a FeedbackItem with a sound key (one bump per key per call). */
export async function logToneError(target: string, example: string, correction?: string, data?: { attemptId?: string; pron?: unknown }): Promise<void> {
  const item: FeedbackItem = {
    category: SOUND_TARGETS.has(target) ? "pronunciation" : "tone",
    severity: 2,
    original: example,
    corrected: example,
    natural: example,
    // Spec: explanation ≤ 25 words.
    explanation_en: (correction ?? `Practise ${target.replace(/_/g, " ")}.`).split(/\s+/).slice(0, 25).join(" "),
    sound: target,
    confidence: 0.8,
    acceptable_variants: [],
  };
  await recordFeedback([item], { level: "pronunciation", data: data?.pron, attemptId: data?.attemptId });
}

export async function logToneSuccess(target: string): Promise<void> {
  await recordSuccess(soundKey(target));
}

/**
 * Which error-log target a syllable verdict belongs to. Returns null for plain tone 1/4
 * slips, which have no drill of their own (they show up in the tuner instead).
 */
export function targetForSyllable(s: { char: string; surface: string; tone: number }, drillTarget?: string): string | null {
  if (drillTarget === "yi_bu_sandhi" && (s.char === "一" || s.char === "不")) return "yi_bu_sandhi";
  if (s.surface === "half3") return "half_third";
  if (s.surface === "0") return "neutral_tone";
  if (s.surface === "2" && s.tone === 3) return "third_sandhi";
  if (s.surface === "2" || s.surface === "3") return "tone2_tone3";
  return null;
}

/**
 * Save one scored attempt and update the error log. `ref` identifies the drill
 * ("accent:ad-half-third:3", "accent:shadow:<line>", "accent:tuner").
 */
export async function saveAccentAttempt(input: {
  ref: string;
  text: string;
  analysis: AttemptAnalysis;
  pron?: PronunciationResult | null;
  drillTarget?: string;
}): Promise<Attempt> {
  const { analysis: a } = input;
  // An ungraded take (silence, half a sentence) must not count as a 0 in the trend.
  const scores: Record<string, number> = { rangeSt: a.scores.rangeSt };
  if (a.tones.graded > 0) scores.tone = a.scores.tone;
  if (a.scores.azure !== undefined) scores.azure = a.scores.azure;
  if (a.scores.fluency !== undefined) scores.fluency = a.scores.fluency;
  if (a.scores.accent !== null) scores.accent = a.scores.accent;
  const attempt: Attempt = {
    id: newId("att"),
    context: "drill",
    prompt: input.text,
    responseText: input.pron?.recognizedText ?? "",
    transcript: input.pron?.recognizedText,
    scores,
    ref: input.ref,
    createdAt: new Date().toISOString(),
  };
  await localWrite("attempts", attempt as unknown as Record<string, unknown>);

  // Error log: one entry per target per attempt (not per syllable) so a single bad
  // attempt can't flood the log.
  const wrongTargets = new Map<string, string>();
  const goodTargets = new Set<string>();
  for (const s of a.tones.syllables) {
    const exp = a.expected[s.index]!;
    const t = targetForSyllable(exp, input.drillTarget);
    if (!t) continue;
    if (s.verdict === "wrong") wrongTargets.set(t, `${input.text} (${s.char})`);
    else if (s.verdict === "good") goodTargets.add(t);
  }
  // Sound drills: Azure's accuracy is the evidence (pitch can't see -n/-ng or ü).
  if (input.drillTarget && a.scores.azure !== undefined && !wrongTargets.has(input.drillTarget)) {
    if (a.scores.azure < 65) wrongTargets.set(input.drillTarget, input.text);
    else if (a.scores.azure >= 85) goodTargets.add(input.drillTarget);
  }
  // The shown result goes into the feedback table exactly once per attempt (with the
  // first logged error, or on its own when the take was clean).
  const shown = input.pron ? { ...input.pron, tip: a.tip } : undefined;
  let stored = false;
  for (const [t, ex] of wrongTargets) {
    await logToneError(t, ex, a.tip, { attemptId: attempt.id, pron: stored ? undefined : shown });
    stored = stored || shown !== undefined;
  }
  if (!stored && shown) await recordFeedback([], { level: "pronunciation", data: shown, attemptId: attempt.id });
  for (const t of goodTargets) if (!wrongTargets.has(t)) await logToneSuccess(t);

  if (a.medianHz > 0 && a.expected.length >= 2) await updateBaseline(a.medianHz);
  return attempt;
}

/** Listening rounds (minimal pairs, family accent, fast speech): only the error log. */
export async function saveListeningResult(target: string, correct: boolean, example: string): Promise<void> {
  if (correct) await logToneSuccess(target);
  else await logToneError(target, example);
}

type Baseline = { hz: number; n: number };

/** Running median-ish baseline: exponential average of clip medians, in log space. */
export async function updateBaseline(hz: number): Promise<Baseline> {
  const cur = await kvGet<Baseline | null>("accent.baseline", null);
  const next: Baseline = cur ? { hz: Math.exp(0.85 * Math.log(cur.hz) + 0.15 * Math.log(hz)), n: cur.n + 1 } : { hz, n: 1 };
  await kvSet("accent.baseline", next);
  return next;
}

/** Baseline Hz once there are a few clips behind it (fewer is too noisy to trust). */
export async function getBaselineHz(): Promise<number | undefined> {
  const cur = await kvGet<Baseline | null>("accent.baseline", null);
  return cur && cur.n >= 3 ? cur.hz : undefined;
}

export async function accentAttempts(limit = 500): Promise<Attempt[]> {
  const rows = await db().attempts.where("context").equals("drill").reverse().sortBy("createdAt");
  return rows.filter((r) => r.ref?.startsWith("accent:")).slice(0, limit);
}

export async function accentErrorLog(): Promise<ErrorLogEntry[]> {
  return (await db().errorLog.toArray()).filter((e) => e.key.startsWith("sound:"));
}
