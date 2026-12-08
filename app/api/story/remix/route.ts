/**
 * POST /api/story/remix { premise } → a signed 3-chapter PlayableStory written from
 * Ivan's own premise (spec 6.4 Agency). The client stores it locally and plays it in
 * the normal player; the signature lets later scene/generation calls trust it.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { newId } from "@/lib/local/db";
import { LearnerBrief } from "@/lib/story/types";
import { generateRemix } from "@/server/story/remix";

const Body = z.object({
  premise: z.string().min(8).max(400),
  learner: LearnerBrief.optional(),
  known: z.array(z.string().max(8)).max(15000).optional(),
});

export const POST = jsonRoute({ name: "story.remix", schema: Body, perMinute: 4, maxBytes: 400_000 }, async (b) => {
  const id = newId().slice(0, 8);
  const { story, attempts, mock } = await generateRemix({ premise: b.premise, learner: b.learner, known: b.known, id });
  return { story, attempts, mock };
});
