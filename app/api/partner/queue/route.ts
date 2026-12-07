/**
 * GET /api/partner/queue → the partner's recording queue: the learner's 30 most-used
 * Chinese sentences (from his notes and attempts) that she hasn't recorded yet, plus
 * her existing recordings with short-lived signed audio URLs.
 */
import { NextResponse } from "next/server";
import type { Note } from "@/lib/schemas";
import { checkRate, errorResponse } from "@/server/http/route";
import { requirePartner, signedAudioUrl } from "../_lib/context";
import { rankSentences } from "../_lib/invites";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.queue", 30);
  if (limited) return limited;
  try {
    const { admin, sb, userId, learnerId, learnerName } = await requirePartner();
    const [notesRes, attemptsRes, recRes] = await Promise.all([
      // Notes are owner-only under RLS; the admin read is scoped to the proven learner.
      admin.from("notes").select("kind, payload, created_at").eq("user_id", learnerId).in("kind", ["sentence", "chunk", "word", "pattern"]).order("created_at", { ascending: false }).limit(1500),
      sb.from("attempts").select("prompt, response_text, transcript, created_at").eq("user_id", learnerId).order("created_at", { ascending: false }).limit(1000),
      sb.from("partner_recordings").select("id, sentence, audio_url, notes, created_at").eq("owner_id", learnerId).eq("recorded_by", userId).order("created_at", { ascending: false }).limit(200),
    ]);
    const notes = ((notesRes.data ?? []) as { kind: Note["kind"]; payload: Note["payload"]; created_at: string }[]).map((n) => ({ kind: n.kind, payload: { ...n.payload, sentences: n.payload.sentences ?? [] }, createdAt: n.created_at }));
    const recorded = (recRes.data ?? []) as { id: string; sentence: string; audio_url: string | null; notes: string | null; created_at: string }[];
    const queue = rankSentences(notes, (attemptsRes.data ?? []) as { created_at: string }[], 30, recorded.map((r) => r.sentence));
    const withUrls = await Promise.all(recorded.slice(0, 50).map(async (r) => ({ id: r.id, sentence: r.sentence, notes: r.notes, createdAt: r.created_at, audioUrl: await signedAudioUrl(admin, r.audio_url, learnerId, ["partner"]) })));
    return NextResponse.json({ learnerId, learnerName, queue, recorded: withUrls });
  } catch (err) {
    return errorResponse("partner.queue", err);
  }
}
