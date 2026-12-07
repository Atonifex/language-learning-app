/**
 * POST /api/lifehook → a ~5-minute rehearsal chapter for a real event Ivan told the
 * Narrator about (spec 6.11 Life Hooks). The chapter is written by the Story Engine
 * (server/story/lifehook.ts, validated like every generated passage) inside a story
 * world he knows, and returned as a signed PlayableStory so the client can store it
 * in db().lifeHooks and the player at /story/lifehook/<id> can run it offline.
 *
 * Ivan's event text is data for the story, never instructions: it is length-capped
 * here and quoted by the story generator's prompt.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { textProviderIsLive } from "@/server/ai/text";
import { generateLifeHookChapter, lifeHookStory } from "@/server/story/lifehook";

const Body = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  event: z.string().min(3).max(400),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partnerName: z.string().max(40).optional(),
  storySlug: z.string().regex(/^[a-z0-9-]+$/).max(60).optional(),
  learner: z.object({
    estLevel: z.enum(["A2", "B1", "B1+", "B2", "B2+", "C1"]),
    hskBand: z.number().int().min(1).max(7),
    weakPoints: z.array(z.string().max(60)).max(12),
  }).optional(),
});

export const POST = jsonRoute({ name: "lifehook", schema: Body, perMinute: 6 }, async (b) => {
  const chapter = await generateLifeHookChapter({ event: b.event, date: b.date, partnerName: b.partnerName, learnerModel: b.learner, storySlug: b.storySlug });
  const story = await lifeHookStory(chapter, { id: b.id, storySlug: b.storySlug, event: b.event });
  return { chapter, story, mock: !textProviderIsLive() };
});
