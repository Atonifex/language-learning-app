/**
 * POST /api/story/judge-scene → did Ivan reach the scene's goal? Criteria come from
 * the server's copy of the scene; the client supplies only the transcript.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { SafeName, SceneLine, SceneRef } from "@/lib/story/types";
import { judgeScene } from "@/server/story/judge";
import { resolveScene } from "@/server/story/scene";

const Body = z.object({ scene: SceneRef, story: z.unknown().optional(), transcript: z.array(SceneLine).max(80), partnerName: SafeName.optional() });

export const POST = jsonRoute({ name: "story.judge_scene", schema: Body, perMinute: 15, maxBytes: 300_000 }, async (b) => {
  const scene = await resolveScene(b.scene, b.story, { partnerName: b.partnerName });
  return judgeScene(scene, b.transcript);
});
