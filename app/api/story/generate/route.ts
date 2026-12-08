/**
 * POST /api/story/generate → generated passages for a chapter's `generated` beats.
 * The client sends ids (slug, chapterId, beatIds) plus bounded learner data; the
 * brief, cast and rules come from the server's own bible (or server-signed content).
 * Called when a chapter starts (and for the next chapter in the background), so
 * passages are cached in run.generated before Ivan reaches them.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { LearnerBrief, LeechWord, MAX_LEECH_WORDS, RunBrief, SafeName } from "@/lib/story/types";
import { resolveStory } from "@/server/story/content";
import { generateChapter } from "@/server/story/generate";

const Body = z.object({
  slug: z.string().max(80),
  story: z.unknown().optional(), // server-signed remix / life-hook content
  chapterId: z.string().max(60),
  beatIds: z.array(z.string().max(60)).max(8).optional(),
  run: RunBrief.optional(),
  learner: LearnerBrief.optional(),
  known: z.array(z.string().max(8)).max(15000).optional(),
  partnerName: SafeName.optional(),
  leechWords: z.array(LeechWord).max(MAX_LEECH_WORDS).optional(), // words flagged "use it in a story"
});

export const POST = jsonRoute({ name: "story.generate", schema: Body, perMinute: 20, maxBytes: 400_000 }, async (b) => {
  const story = await resolveStory(b.slug, b.story);
  const passages = await generateChapter({ story, chapterId: b.chapterId, beatIds: b.beatIds, run: b.run, learner: b.learner, known: b.known, partnerName: b.partnerName, leechWords: b.leechWords });
  // Validation issues are for the eval, not the phone.
  return { passages: Object.fromEntries(Object.entries(passages).map(([id, { issues: _issues, ...p }]) => [id, p])) };
});
