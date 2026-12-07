/**
 * GET /api/partner/lines?story=<slug>&chapter=<id> → character lines for the partner
 * to voice (spec 6.10). Without `chapter`, lists the story's chapters that have
 * lines for female characters; with it, returns those lines plus which ones she has
 * already recorded. Her recordings are stored with notes "line:<slug>/<chapter>/<key>"
 * so the story player can prefer her voice over TTS for that line.
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { loadBible, zhSlugs } from "@/server/story/content";
import { requirePartner } from "../_lib/context";
import { femaleLines } from "../_lib/lines";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.lines", 30);
  if (limited) return limited;
  try {
    const { sb, userId, learnerId } = await requirePartner();
    const url = new URL(req.url);
    const slugs = await zhSlugs();
    const slug = url.searchParams.get("story") ?? "meet-the-family";
    if (!slugs.includes(slug)) return NextResponse.json({ error: "story_not_found" }, { status: 404 });
    const bible = await loadBible(slug);
    const chapterId = url.searchParams.get("chapter");
    if (!chapterId) {
      const chapters = bible.acts.flatMap((a) => a.chapters).map((c) => ({ id: c.id, number: c.number, title: c.title, lines: femaleLines(bible, c.id).length })).filter((c) => c.lines > 0);
      return NextResponse.json({ stories: slugs, story: { slug, title: bible.meta.title }, chapters });
    }
    const lines = femaleLines(bible, chapterId);
    const { data } = await sb.from("partner_recordings").select("notes").eq("owner_id", learnerId).eq("recorded_by", userId).like("notes", `line:${slug}/${chapterId}/%`);
    const done = new Set(((data ?? []) as { notes: string }[]).map((r) => r.notes.split("/").slice(2).join("/")));
    return NextResponse.json({ story: { slug, title: bible.meta.title }, chapterId, lines: lines.map((l) => ({ ...l, recorded: done.has(l.key) })) });
  } catch (err) {
    return errorResponse("partner.lines", err);
  }
}
