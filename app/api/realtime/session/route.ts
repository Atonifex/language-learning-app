/**
 * POST /api/realtime/session { scene: {kind, slug, chapterId, beatId} … } → a
 * short-lived OpenAI Realtime client secret plus the scene's display info.
 *
 * The client NEVER sends a prompt: instructions are built here from the bible (or the
 * side-quest deck / a companion / server-signed remix content) and only the ephemeral
 * `ek_…` secret leaves the server. Instructions are never logged or returned.
 * Without an OpenAI key the route answers `mode: "mock"` and the client runs the
 * text-and-browser-speech version of the same scene.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { LearnerBrief, MemoryContext, SafeName, SceneRef } from "@/lib/story/types";
import { mintRealtimeSecret } from "@/server/realtime/openai";
import { openaiVoiceFor, resolveScene, sceneInstructions } from "@/server/story/scene";

const Body = z.object({
  scene: SceneRef,
  story: z.unknown().optional(),
  memory: MemoryContext.optional(),
  learner: LearnerBrief.optional(),
  partnerName: SafeName.optional(),
  dialRate: z.number().min(0.5).max(1.5).optional(),
  premium: z.boolean().optional(),
});

export const POST = jsonRoute({ name: "realtime.session", schema: Body, perMinute: 10, maxBytes: 300_000 }, async (b) => {
  const scene = await resolveScene(b.scene, b.story, { partnerName: b.partnerName });
  const lead = scene.characters[0]!;
  const voice = openaiVoiceFor(lead);
  const instructions = await sceneInstructions({ scene, memory: b.memory, learner: b.learner, dialRate: b.dialRate, partnerName: b.partnerName });
  const mint = await mintRealtimeSecret({ instructions, voice, premium: b.premium, speed: b.dialRate ? Math.max(0.8, Math.min(1.1, b.dialRate)) : 0.95 });
  // Scenes are capped at their own length (≤ 4 min); Free Talk uses the session cap.
  const sceneSeconds = Math.round(scene.info.maxMinutes * 60);
  return { ...mint, info: scene.info, voice, sceneSeconds: Math.min(sceneSeconds, mint.maxSeconds) };
});
