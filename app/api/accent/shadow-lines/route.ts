/**
 * GET /api/accent/shadow-lines → { lines: ShadowLine[] }
 * Male characters' dialogue lines (5-10 s) from every story bible, for shadowing.
 * Extracted on the server so the browser never downloads ~1 MB of bibles; the
 * response is small and cacheable (content only changes on deploy).
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { loadBible, zhSlugs } from "@/server/story/content";
import { shadowLines, type ShadowLine } from "@/lib/accent/shadow";

export async function GET(req: Request) {
  const limited = checkRate(req, "accent-shadow-lines", 30);
  if (limited) return limited;
  try {
    const lines: ShadowLine[] = [];
    for (const slug of await zhSlugs()) {
      // One bad bible (mid-edit by the content team) must not take the screen down.
      try { lines.push(...shadowLines(await loadBible(slug))); } catch { /* skip */ }
    }
    return NextResponse.json({ lines }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (err) {
    return errorResponse("accent-shadow-lines", err);
  }
}
