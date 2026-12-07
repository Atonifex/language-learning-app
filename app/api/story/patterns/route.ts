/** GET /api/story/patterns → { id: { id, pattern, meaning_en, example } } for display and detection. */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { getPatterns } from "@/server/story/content";

export async function GET(req: Request) {
  const limited = checkRate(req, "story.patterns", 60);
  if (limited) return limited;
  try {
    const all = await getPatterns();
    const out = Object.fromEntries([...all.values()].map((p) => [p.id, { id: p.id, pattern: p.pattern, meaning_en: p.meaning_en.split(/(?<=\.)\s/)[0], example: p.examples[0] ? { zh: p.examples[0].zh, en: p.examples[0].en } : undefined }]));
    return NextResponse.json(out, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (err) {
    return errorResponse("story.patterns", err);
  }
}
