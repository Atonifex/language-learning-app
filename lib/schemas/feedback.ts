/**
 * The Feedback Engine contract (spec 6.6). One item schema serves all five layers
 * (micro, turn, pronunciation, Upgrade Report, weekly). Every AI response is parsed
 * through these schemas, so a malformed model reply is caught on the server and
 * never reaches the UI.
 */
import { z } from "zod";

export const FeedbackCategory = z.enum([
  "grammar",
  "word_choice",
  "register",
  "naturalness",
  "pronunciation",
  "tone",
  "fluency",
  "complexity",
  "comprehension",
]);
export type FeedbackCategory = z.infer<typeof FeedbackCategory>;

/**
 * One piece of feedback. Severity: 1 = meaning-breaking, 2 = unnatural,
 * 3 = upgrade opportunity. Confidence below 0.6 is shown as a suggestion only.
 */
export const FeedbackItem = z.object({
  category: FeedbackCategory,
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  original: z.string(),
  corrected: z.string(),
  natural: z.string(),
  advanced: z.string().optional(),
  // Hard cap from the spec: 25 words. We enforce it in the engine (truncate) and
  // flag it in evals, rather than rejecting the whole response here.
  explanation_en: z.string(),
  example_zh: z.string().optional(),
  pattern_id: z.string().optional(),
  sound: z.string().optional(),
  confidence: z.number().min(0).max(1),
  acceptable_variants: z.array(z.string()).default([]),
});
export type FeedbackItem = z.infer<typeof FeedbackItem>;

/** Chip colour shown under a transcript line in a scene. */
export const ChipVerdict = z.enum(["green", "amber", "red"]);
export type ChipVerdict = z.infer<typeof ChipVerdict>;

/** Where an attempt came from; drives how feedback is phrased and stored. */
export const AttemptContext = z.enum(["card", "scene", "drill", "news", "free_talk", "placement", "game", "partner"]);
export type AttemptContext = z.infer<typeof AttemptContext>;

/** Register meter for the Upgrade Report: two axes, each -1..1. */
export const RegisterMeter = z.object({
  formality: z.number().min(-1).max(1), // -1 casual … +1 formal
  softness: z.number().min(-1).max(1), // -1 neutral/direct … +1 cutesy/soft
  notes: z.array(z.string()).default([]),
});
export type RegisterMeter = z.infer<typeof RegisterMeter>;

/** Result of evaluating one turn (a typed or spoken line). */
export const TurnFeedback = z.object({
  verdict: ChipVerdict,
  understood: z.boolean(),
  items: z.array(FeedbackItem).max(3),
  praise: z.string().optional(), // must be specific, never "Good job!"
  recast: z.string().optional(), // natural in-character restatement
  register: RegisterMeter.optional(),
});
export type TurnFeedback = z.infer<typeof TurnFeedback>;

/** Per-character pronunciation detail from Azure (or the mock). */
export const SyllableScore = z.object({
  char: z.string(),
  pinyin: z.string(),
  expectedTone: z.number().int().min(0).max(5), // 5 = neutral in pinyin-pro numbering
  accuracy: z.number().min(0).max(100),
  errorType: z.enum(["None", "Mispronunciation", "Omission", "Insertion", "UnexpectedBreak", "MissingBreak", "Monotone"]).default("None"),
  offsetMs: z.number().optional(),
  durationMs: z.number().optional(),
});
export type SyllableScore = z.infer<typeof SyllableScore>;

export const PronunciationResult = z.object({
  referenceText: z.string(),
  recognizedText: z.string(),
  accuracy: z.number().min(0).max(100),
  fluency: z.number().min(0).max(100),
  completeness: z.number().min(0).max(100),
  prosody: z.number().min(0).max(100).optional(),
  overall: z.number().min(0).max(100),
  syllables: z.array(SyllableScore),
  tip: z.string(), // one specific, actionable tip
  items: z.array(FeedbackItem).max(3).default([]),
});
export type PronunciationResult = z.infer<typeof PronunciationResult>;

/** One priority in an Upgrade Report (spec 6.6 layer 4). */
export const UpgradePriority = z.object({
  said: z.string(),
  corrected: z.string(),
  natural: z.string(),
  advanced: z.string().optional(),
  why: z.string(),
  category: FeedbackCategory,
  pattern_id: z.string().optional(),
});
export type UpgradePriority = z.infer<typeof UpgradePriority>;

export const UpgradeReport = z.object({
  priorities: z.array(UpgradePriority).max(3),
  didWell: z.string(), // one specific thing done well
  register: RegisterMeter.optional(),
  structuresUsed: z.array(z.string()).default([]), // pattern ids used unprompted
});
export type UpgradeReport = z.infer<typeof UpgradeReport>;

/** Weekly report in the Narrator's voice (layer 5). */
export const WeeklyReport = z.object({
  narratorIntro: z.string(),
  errorsFixed: z.array(z.string()),
  newStructuresUsed: z.array(z.string()),
  accentTrend: z.string(),
  nextFocus: z.array(z.string()).max(3),
  partnerCheckPrompt: z.string(),
});
export type WeeklyReport = z.infer<typeof WeeklyReport>;

/** Error-log entry lifecycle: active → improving → fixed (and back if it recurs). */
export const ErrorStatus = z.enum(["active", "improving", "fixed"]);
export const ErrorLogEntry = z.object({
  id: z.string(),
  errorType: FeedbackCategory,
  key: z.string(), // pattern id, sound id or normalized error signature (dedupe key)
  example: z.string(),
  correction: z.string().optional(),
  count: z.number().int().min(0),
  hitsSinceLastError: z.number().int().min(0).default(0), // correct uses since last error
  lastSeen: z.string(),
  status: ErrorStatus,
  source: z.enum(["engine", "partner", "placement"]).default("engine"),
});
export type ErrorLogEntry = z.infer<typeof ErrorLogEntry>;
