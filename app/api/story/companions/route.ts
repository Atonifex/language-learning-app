/** GET /api/story/companions → every Free Talk companion with where Ivan meets them. */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { listCompanions } from "@/server/story/companions";

export async function GET(req: Request) {
  const limited = checkRate(req, "story.companions", 60);
  if (limited) return limited;
  try {
    return NextResponse.json({ companions: await listCompanions() }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (err) {
    return errorResponse("story.companions", err);
  }
}
