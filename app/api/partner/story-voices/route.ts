/**
 * GET /api/partner/story-voices?story=<slug> → for the LEARNER: the story lines his
 * partner has voiced, as [{ sentence, url }] with short-lived signed URLs. The story
 * player plays her recording instead of TTS for those lines (spec 6.10: the human
 * "ractor" gives the Primer its warmth).
 *
 * Degrades quietly: without Supabase, when signed out, or for a partner account it
 * returns an empty list, because the story must play the same with or without her.
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse, HttpError } from "@/server/http/route";
import { getAdminClient } from "@/server/db/supabase";
import { requireLearner, signedAudioUrl } from "../_lib/context";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.storyVoices", 30);
  if (limited) return limited;
  const slug = new URL(req.url).searchParams.get("story") ?? "";
  // Slugs are kebab-case ids; anything else can't match a recording, and rejecting it
  // keeps the LIKE pattern below free of wildcards from the query string.
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return NextResponse.json({ voices: [] });
  try {
    const { sb, userId } = await requireLearner();
    const admin = getAdminClient();
    if (!admin) return NextResponse.json({ voices: [] });
    const { data } = await sb.from("partner_recordings").select("sentence, audio_url, created_at")
      .eq("owner_id", userId).like("notes", `line:${slug}/%`).order("created_at", { ascending: false }).limit(300);
    // Newest take wins when she re-recorded a line.
    const seen = new Set<string>();
    const rows = ((data ?? []) as { sentence: string; audio_url: string | null }[]).filter((r) => r.audio_url && !seen.has(r.sentence) && seen.add(r.sentence));
    const voices = (await Promise.all(rows.map(async (r) => ({ sentence: r.sentence, url: await signedAudioUrl(admin, r.audio_url, userId, ["partner"]) }))))
      .filter((v): v is { sentence: string; url: string } => !!v.url);
    return NextResponse.json({ voices });
  } catch (err) {
    if (err instanceof HttpError && [401, 403, 503].includes(err.status)) return NextResponse.json({ voices: [] });
    return errorResponse("partner.storyVoices", err);
  }
}
