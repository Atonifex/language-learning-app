/**
 * GET /api/partner/attempts → the learner's recent attempts for the partner to rate,
 * newest first, skipping ones she has already rated. Accent-check passages (with
 * audio) come first; text-only attempts let her rate wording and register.
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse } from "@/server/http/route";
import { requirePartner, signedAudioUrl } from "../_lib/context";

export const dynamic = "force-dynamic";

type Row = { id: string; context: string; prompt: string | null; response_text: string | null; transcript: string | null; audio_url: string | null; ref: string | null; created_at: string };

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.attempts", 30);
  if (limited) return limited;
  try {
    const { sb, admin, userId, learnerId, learnerName } = await requirePartner();
    const [att, rated] = await Promise.all([
      sb.from("attempts").select("id, context, prompt, response_text, transcript, audio_url, ref, created_at").eq("user_id", learnerId).order("created_at", { ascending: false }).limit(60),
      sb.from("partner_ratings").select("attempt_id").eq("rated_by", userId).not("attempt_id", "is", null).limit(1000),
    ]);
    const done = new Set(((rated.data ?? []) as { attempt_id: string }[]).map((r) => r.attempt_id));
    const rows = ((att.data ?? []) as Row[]).filter((r) => !done.has(r.id) && /\p{Script=Han}/u.test(r.response_text ?? r.transcript ?? r.prompt ?? ""));
    const items = await Promise.all(rows.slice(0, 25).map(async (r) => ({
      id: r.id,
      kind: r.ref?.startsWith("accent-check:") ? ("accent_check" as const) : ("attempt" as const),
      context: r.context,
      prompt: r.prompt,
      said: r.transcript || r.response_text || r.prompt || "",
      createdAt: r.created_at,
      audioUrl: await signedAudioUrl(admin, r.audio_url, learnerId),
    })));
    items.sort((a, b) => Number(b.kind === "accent_check") - Number(a.kind === "accent_check"));
    return NextResponse.json({ learnerName, items });
  } catch (err) {
    return errorResponse("partner.attempts", err);
  }
}
