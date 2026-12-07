/**
 * Learner side of Partner Mode invites.
 *  POST /api/partner/invite → create a single-use token (RLS: learner manages own invites)
 *  GET  /api/partner/invite → open invites and the current partner, if any
 * The link is /partner/join?token=…; the partner signs in by magic link first (the
 * proxy redirects /partner/* to /login?next=…), then the join page accepts it.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRate, errorResponse, jsonRoute } from "@/server/http/route";
import { getAdminClient } from "@/server/db/supabase";
import { requireLearner } from "../_lib/context";
import { INVITE_DAYS, newInviteToken } from "../_lib/invites";

export const dynamic = "force-dynamic";

export const POST = jsonRoute({ name: "partner.invite", schema: z.object({}).passthrough(), perMinute: 5 }, async (_b, req) => {
  const { sb, userId } = await requireLearner();
  const token = newInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString();
  const { error } = await sb.from("partner_invites").insert({ token, learner_id: userId, expires_at: expiresAt });
  if (error) throw new Error(`invite insert failed: ${error.code}`);
  const origin = new URL(req.url).origin;
  return { token, url: `${origin}/partner/join?token=${token}`, expiresAt };
});

export async function GET(req: Request) {
  const limited = checkRate(req, "partner.invite.get", 30);
  if (limited) return limited;
  try {
    const { sb, userId } = await requireLearner();
    const { data: invites } = await sb.from("partner_invites").select("token, accepted_by, created_at, expires_at").eq("learner_id", userId).order("created_at", { ascending: false }).limit(10);
    // The partner's profile row is hers; the admin client reads just her display name.
    const admin = getAdminClient();
    const { data: partner } = admin ? await admin.from("profiles").select("id, display_name").eq("role", "partner").eq("learner_id", userId).maybeSingle() : { data: null };
    return NextResponse.json({ invites: invites ?? [], partner });
  } catch (err) {
    return errorResponse("partner.invite.get", err);
  }
}
