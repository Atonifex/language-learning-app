/**
 * Typed calls for the live-scene routes. The client only ever sends a SceneRef plus
 * bounded learner data (memory facts, level, his own lines); the server rebuilds every
 * prompt from its own content (see app/api/realtime/session).
 */
import { z } from "zod";
import { postJson } from "@/lib/client/api";
import type { LearnerBrief, MemoryContext, PlayableStory, SceneInfo, SceneLine, SceneRef } from "@/lib/story/types";

const Any = z.any();

export type SessionResponse = (
  | { mode: "live"; clientSecret: string; expiresAt: number; model: string; usageTicket?: string }
  | { mode: "mock" }
) & { maxSeconds: number; idleSeconds: number; info: SceneInfo; voice: string; sceneSeconds: number };

export type SceneReq = { scene: SceneRef; story?: PlayableStory; partnerName?: string };

export async function startSession(r: SceneReq & { memory?: MemoryContext; learner?: LearnerBrief; dialRate?: number; premium?: boolean }): Promise<SessionResponse> {
  return (await postJson("/api/realtime/session", r, Any)) as SessionResponse;
}

export type SceneReply = { speaker: string; zh: string; en: string; recast?: string; wrapUp: boolean; mock?: boolean };

export async function sceneTurn(r: SceneReq & { history: SceneLine[]; text: string; memory?: MemoryContext; learner?: LearnerBrief }): Promise<SceneReply> {
  return (await postJson("/api/story/scene-turn", { ...r, history: r.history.slice(-40) }, Any)) as SceneReply;
}

export type Judgement = { success: boolean; score: number; criteria: { text: string; met: boolean; evidence?: string }[]; summary_en: string; highlight?: string; patternsUsed: string[]; mock?: boolean };

export async function judgeScene(r: SceneReq & { transcript: SceneLine[] }): Promise<Judgement> {
  return (await postJson("/api/story/judge-scene", { ...r, transcript: r.transcript.slice(-80) }, Any)) as Judgement;
}

export type Extracted = { facts: { fact: string; category: string }[]; relationshipDelta: number; mood: string; insights: string[] };

export async function extractMemory(r: { characterName: string; transcript: SceneLine[]; existingFacts: string[]; success?: boolean }): Promise<Extracted> {
  return (await postJson("/api/memory/extract", { ...r, transcript: r.transcript.slice(-80), existingFacts: r.existingFacts.slice(0, 12) }, Any)) as Extracted;
}

/**
 * Settle a live session at hang-up (best effort). The server already reserved the
 * full session cost at mint; this refunds the unused part using the signed ticket.
 * Each minted session (including reconnects) has its own ticket.
 */
export function recordUsage(seconds: number, mode: "live" | "mock", ticket?: string): void {
  if (mode !== "live" || !ticket) return;
  void postJson("/api/realtime/usage", { seconds: Math.min(3600, Math.max(0, Math.round(seconds))), mode, ticket }, Any).catch(() => undefined);
}
