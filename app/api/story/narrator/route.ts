/** POST /api/story/narrator → one bilingual line from 说书人 for the given moment. */
import { jsonRoute } from "@/server/http/route";
import { NarratorInput, narratorLine } from "@/server/story/narrator";

export const POST = jsonRoute({ name: "story.narrator", schema: NarratorInput, perMinute: 20 }, async (b) => narratorLine(b));
