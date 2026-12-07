/**
 * Weekly 10-minute accent check, learner side.
 *  POST /api/partner/accent-check → after Ivan uploads his 3 readings to
 *    `${userId}/accent-check/<week>/<passageId>.wav` (his own folder), register them
 *    as attempts (context "partner", ref "accent-check:<week>:<passageId>") so his
 *    partner sees them in her rating list with audio.
 *  GET → which passages of this week are already recorded.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRate, errorResponse, HttpError, jsonRoute } from "@/server/http/route";
import { requireLearner } from "../_lib/context";

export const dynamic = "force-dynamic";

const Body = z.object({
  week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  passages: z.array(z.object({ id: z.string().regex(/^p\d{1,2}$/), text: z.string().min(1).max(300), path: z.string().max(200) })).min(1).max(3),
});

export const POST = jsonRoute({ name: "partner.accent-check", schema: Body, perMinute: 10 }, async (b) => {
  const { sb, userId } = await requireLearner();
  const rows = b.passages.map((p) => {
    if (p.path !== `${userId}/accent-check/${b.week}/${p.id}.wav`) throw new HttpError(400, "bad_path");
    return { id: `acc_${userId.slice(0, 8)}_${b.week}_${p.id}`, user_id: userId, context: "partner", prompt: p.text, response_text: p.text, audio_url: p.path, ref: `accent-check:${b.week}:${p.id}` };
  });
  const { error } = await sb.from("attempts").upsert(rows);
  if (error) throw new Error(`attempt insert failed: ${error.code}`);
  return { ok: true, count: rows.length };
});

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.accent-check.get", 30);
  if (limited) return limited;
  try {
    const { sb, userId } = await requireLearner();
    const week = new URL(req.url).searchParams.get("week") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return NextResponse.json({ error: "bad_week" }, { status: 400 });
    const { data } = await sb.from("attempts").select("ref").eq("user_id", userId).like("ref", `accent-check:${week}:%`);
    return NextResponse.json({ recorded: ((data ?? []) as { ref: string }[]).map((r) => r.ref.split(":")[2]) });
  } catch (err) {
    return errorResponse("partner.accent-check.get", err);
  }
}
