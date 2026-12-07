/**
 * Client-side entry points to the Feedback Engine (spec 6.6). Every feature (cards,
 * stories, games, accent drills, news) calls these functions instead of hitting
 * routes directly, so the engine's contract lives in one place.
 *
 * Contract (implemented by server/feedback + app/api/feedback/*):
 *  - judgeAnswer:       is a typed/spoken answer acceptable? (cards, games, speak beats)
 *  - getTurnFeedback:   chips + recast for one line in a scene (async, non-blocking)
 *  - getUpgradeReport:  end-of-scene / end-of-session top-3 fixes
 *  - scorePronunciation: Azure (or mock) + one tip, per character
 *  - getWeeklyReport:   Narrator's weekly summary from local aggregates (layer 5)
 * Each result is persisted locally (feedback table) and fed to the error log via
 * lib/feedback/error-log.ts so the app can track whether fixes stick.
 */
import { z } from "zod";
import { AttemptContext, FeedbackCategory, PronunciationResult, TurnFeedback, UpgradeReport, WeeklyReport } from "@/lib/schemas";
import { postAudio, postJson } from "@/lib/client/api";

export const JudgeRequest = z.object({
  context: AttemptContext,
  prompt: z.string().max(500), // what was asked (English prompt or situation)
  answer: z.string().max(500), // what Ivan typed or the transcript of what he said
  accepted: z.array(z.string()).max(10).default([]), // model answers known to be correct
  targetPattern: z.string().optional(),
  lang: z.enum(["zh", "es"]).default("zh"),
  responseMs: z.number().int().min(0).optional(),
});
export type JudgeRequest = z.input<typeof JudgeRequest>;

export const JudgeResult = z.object({
  correct: z.boolean(),
  score: z.number().min(0).max(1), // 1 = native-like, 0.6 = understandable
  suggestedRating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  feedback: TurnFeedback,
  mock: z.boolean().default(false),
});
export type JudgeResult = z.infer<typeof JudgeResult>;

export const TurnRequest = z.object({
  context: AttemptContext,
  text: z.string().min(1).max(500),
  situation: z.string().max(600).optional(), // scene goal / what the other person said
  character: z.string().max(80).optional(), // who he's talking to (register expectations)
  targetPatterns: z.array(z.string()).max(8).default([]),
  lang: z.enum(["zh", "es"]).default("zh"),
});
export type TurnRequest = z.input<typeof TurnRequest>;

export const ReportRequest = z.object({
  context: AttemptContext,
  turns: z.array(z.object({ text: z.string().max(500), situation: z.string().max(300).optional() })).min(1).max(40),
  targetPatterns: z.array(z.string()).max(10).default([]),
  lang: z.enum(["zh", "es"]).default("zh"),
});
export type ReportRequest = z.input<typeof ReportRequest>;

/**
 * Weekly Report input: aggregates the browser computes from the local error log and
 * session history (lib/feedback/error-log.ts `weeklyAggregates`). Sending aggregates,
 * not raw transcripts, keeps the request small and private.
 */
const WeeklyErrorRef = z.object({
  key: z.string().max(80),
  errorType: FeedbackCategory,
  example: z.string().max(200),
  correction: z.string().max(200).optional(),
  count: z.number().int().min(0).default(1),
});
export const WeeklyRequest = z.object({
  lang: z.enum(["zh", "es"]).default("zh"),
  weekOf: z.string().max(40), // ISO date of the week's Monday
  partnerName: z.string().max(40).optional(),
  minutesPracticed: z.number().min(0).max(10_000).optional(),
  sessions: z.number().int().min(0).max(200).optional(),
  errorsFixed: z.array(WeeklyErrorRef).max(20).default([]),
  errorsImproving: z.array(WeeklyErrorRef).max(20).default([]),
  errorsActive: z.array(WeeklyErrorRef).max(20).default([]),
  structuresUsed: z.array(z.string().max(60)).max(40).default([]), // pattern ids used unprompted this week
  accent: z.array(z.object({ week: z.string().max(40), score: z.number().min(0).max(100) })).max(12).default([]),
});
export type WeeklyRequest = z.input<typeof WeeklyRequest>;

export const TurnResponse = TurnFeedback.extend({ mock: z.boolean().default(false) });
export const ReportResponse = UpgradeReport.extend({ mock: z.boolean().default(false) });
export const WeeklyResponse = WeeklyReport.extend({ mock: z.boolean().default(false) });
export const PronResponse = PronunciationResult.extend({ mock: z.boolean().default(false) });

export function judgeAnswer(req: JudgeRequest, signal?: AbortSignal) {
  return postJson("/api/feedback/judge", JudgeRequest.parse(req), JudgeResult, { signal });
}

export function getTurnFeedback(req: TurnRequest, signal?: AbortSignal) {
  return postJson("/api/feedback/turn", TurnRequest.parse(req), TurnResponse, { signal });
}

export function getUpgradeReport(req: ReportRequest) {
  return postJson("/api/feedback/report", ReportRequest.parse(req), ReportResponse);
}

export function getWeeklyReport(req: WeeklyRequest) {
  return postJson("/api/feedback/weekly", WeeklyRequest.parse(req), WeeklyResponse);
}

export function scorePronunciation(wav: Blob, referenceText: string, lang: "zh" | "es" = "zh") {
  const q = new URLSearchParams({ ref: referenceText, lang: lang === "es" ? "es-ES" : "zh-CN" });
  return postAudio(`/api/speech/assess?${q.toString()}`, wav, PronResponse);
}
