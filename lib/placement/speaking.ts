/**
 * Contract for the 60-second speaking sample (spec 6.1 placement, step d), shared by
 * the browser and app/api/placement/speaking. The server (server/placement/speaking.ts)
 * rates four skills from the transcript and returns up to 3 feedback items, which the
 * client logs to the error log as his first entries (source "placement").
 */
import { z } from "zod";
import { FeedbackItem } from "@/lib/schemas";
import { postJson } from "@/lib/client/api";

export const SpeakingRequest = z.object({
  prompt: z.string().min(1).max(300),
  transcript: z.string().trim().min(1).max(2000),
  via: z.enum(["voice", "text"]),
  // Seconds of actual recording (voice only); lets the rater judge speed honestly.
  durationSec: z.number().min(0).max(180).optional(),
  partnerName: z.string().max(16).optional(),
});
export type SpeakingRequest = z.input<typeof SpeakingRequest>;

const Score = z.number().int().min(0).max(100);

export const SpeakingSkills = z.object({
  fluency: Score, // speed, few restarts, sentences that keep going
  grammarRange: Score, // variety of structures (connectors, complements, 把/被, 是…的)
  vocabulary: Score, // range and level of words, beyond HSK 1-3 basics
  register: Score, // 100 = relaxed, natural adult male register; low = cutesy/soft or stiff textbook
});
export type SpeakingSkills = z.infer<typeof SpeakingSkills>;

export const SpeakingEstimate = z.object({
  skills: SpeakingSkills,
  summary: z.string().min(1).max(400), // one or two specific sentences, English
  didWell: z.string().min(1).max(240), // one specific strength, quoting him
  items: z.array(FeedbackItem).max(3),
  structuresUsed: z.array(z.string().max(40)).max(10).default([]),
});
export type SpeakingEstimate = z.infer<typeof SpeakingEstimate>;

export const SpeakingResponse = SpeakingEstimate.extend({ mock: z.boolean().default(false) });
export type SpeakingResponse = z.infer<typeof SpeakingResponse>;

export function estimateSpeaking(req: SpeakingRequest, signal?: AbortSignal) {
  return postJson("/api/placement/speaking", SpeakingRequest.parse(req), SpeakingResponse, { signal });
}
