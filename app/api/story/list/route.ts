/**
 * GET /api/story/list?lang=zh|es → story library summaries (+ side quests for zh).
 * Progress is merged in on the client from IndexedDB runs.
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { getSideQuests, listSummaries } from "@/server/story/content";

export async function GET(req: Request) {
  const limited = checkRate(req, "story.list", 60);
  if (limited) return limited;
  const lang = new URL(req.url).searchParams.get("lang") === "es" ? "es" : "zh";
  try {
    const [stories, sideQuests] = await Promise.all([listSummaries(lang), lang === "zh" ? getSideQuests() : Promise.resolve([])]);
    return NextResponse.json({ stories, sideQuests }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    return errorResponse("story.list", err);
  }
}
