/**
 * POST /api/story/scene-turn → one in-character reply for the text path of a scene
 * (mock live scenes with no OpenAI key, and typed Free Talk). Scene data is rebuilt
 * on the server from the SceneRef; the client sends only the transcript and his line.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { LearnerBrief, MemoryContext, SafeName, SceneLine, SceneRef } from "@/lib/story/types";
import { resolveScene, sceneTurn } from "@/server/story/scene";

const Body = z.object({
  scene: SceneRef,
  story: z.unknown().optional(),
  history: z.array(SceneLine).max(60).default([]),
  text: z.string().min(1).max(400),
  memory: MemoryContext.optional(),
  learner: LearnerBrief.optional(),
  partnerName: SafeName.optional(),
});

export const POST = jsonRoute({ name: "story.scene_turn", schema: Body, perMinute: 40, maxBytes: 300_000 }, async (b) => {
  const scene = await resolveScene(b.scene, b.story, { partnerName: b.partnerName });
  return sceneTurn({ scene, history: b.history, userText: b.text, memory: b.memory, learner: b.learner, partnerName: b.partnerName });
});
