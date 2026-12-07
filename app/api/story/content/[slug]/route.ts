/**
 * GET /api/story/content/<slug> → the whole PlayableStory (all chapters) for the
 * player. Bibles are static content, so the response is cacheable; {partnerName} is
 * filled in on the client from the local profile.
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { getPlayable } from "@/server/story/content";

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const limited = checkRate(req, "story.content", 60);
  if (limited) return limited;
  try {
    const { slug } = await ctx.params;
    return NextResponse.json(await getPlayable(slug), { headers: { "Cache-Control": "public, max-age=600" } });
  } catch (err) {
    return errorResponse("story.content", err);
  }
}
