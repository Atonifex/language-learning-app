/**
 * GET /api/partner/feedback → for the LEARNER: his partner's ratings (with the
 * attempt text they refer to and signed voice-note URLs) and her recordings. The
 * client merges new ratings into the local error log (source "partner").
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { getAdminClient } from "@/server/db/supabase";
import { requireLearner, signedAudioUrl } from "../_lib/context";

export const dynamic = "force-dynamic";

type RatingRow = { id: string; attempt_id: string | null; rating: "native" | "bit_off" | "very_off"; checklist: { kind?: string; items?: string[] } | string[] | null; note: string | null; audio_url: string | null; created_at: string };

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.feedback", 30);
  if (limited) return limited;
  try {
    const { sb, userId } = await requireLearner();
    const admin = getAdminClient();
    const [ratingsRes, recRes] = await Promise.all([
      sb.from("partner_ratings").select("id, attempt_id, rating, checklist, note, audio_url, created_at").eq("owner_id", userId).order("created_at", { ascending: false }).limit(200),
      sb.from("partner_recordings").select("id, sentence, audio_url, notes, created_at").eq("owner_id", userId).order("created_at", { ascending: false }).limit(200),
    ]);
    const ratings = (ratingsRes.data ?? []) as RatingRow[];
    const ids = ratings.map((r) => r.attempt_id).filter((x): x is string => !!x);
    const { data: atts } = ids.length ? await sb.from("attempts").select("id, response_text, transcript, prompt").in("id", ids) : { data: [] };
    const said = new Map(((atts ?? []) as { id: string; response_text: string | null; transcript: string | null; prompt: string | null }[]).map((a) => [a.id, a.transcript || a.response_text || a.prompt || ""]));
    const sign = (p: string | null) => (admin ? signedAudioUrl(admin, p, userId, ["partner"]) : Promise.resolve(null));
    return NextResponse.json({
      ratings: await Promise.all(ratings.map(async (r) => {
        const c = Array.isArray(r.checklist) ? { items: r.checklist } : r.checklist ?? {};
        return { id: r.id, attemptId: r.attempt_id, rating: r.rating, kind: c.kind ?? "attempt", checklist: c.items ?? [], note: r.note, said: r.attempt_id ? said.get(r.attempt_id) ?? "" : "", createdAt: r.created_at, audioUrl: await sign(r.audio_url) };
      })),
      recordings: await Promise.all(((recRes.data ?? []) as { id: string; sentence: string; audio_url: string | null; notes: string | null; created_at: string }[]).map(async (r) => ({ id: r.id, sentence: r.sentence, notes: r.notes, createdAt: r.created_at, audioUrl: await sign(r.audio_url) }))),
    });
  } catch (err) {
    return errorResponse("partner.feedback", err);
  }
}
