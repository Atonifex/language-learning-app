/**
 * POST /api/partner/accept { token } → makes the signed-in user the learner's partner.
 * Validates the token (format, exists, not expired, not used by someone else, not the
 * learner himself), then with the admin client sets her profile role=partner and
 * learner_id, and marks the invite accepted. The admin client is needed because
 * profiles.role is locked against self-service changes (migration
 * 20261208000000_partner_storage.sql), which is what stops anyone from simply
 * declaring themselves a partner.
 */
import { z } from "zod";
import { HttpError, jsonRoute } from "@/server/http/route";
import { getAdminClient } from "@/server/db/supabase";
import { requireUser } from "../_lib/context";
import { checkInvite, type InviteRow } from "../_lib/invites";

export const POST = jsonRoute({ name: "partner.accept", schema: z.object({ token: z.string().max(100) }), perMinute: 10 }, async ({ token }) => {
  const { userId, profile } = await requireUser();
  const admin = getAdminClient();
  if (!admin) throw new HttpError(503, "cloud_not_configured");
  const { data } = await admin.from("partner_invites").select("token, learner_id, accepted_by, expires_at").eq("token", token).maybeSingle();
  const check = checkInvite(token, (data as InviteRow | null) ?? null, userId);
  if (!check.ok) return { ok: false as const, reason: check.reason, message: check.message };
  if (profile.role === "partner" && profile.learner_id && profile.learner_id !== check.learnerId) {
    return { ok: false as const, reason: "other_learner", message: "This account is already a partner for someone else." };
  }
  if (!check.alreadyAccepted) {
    // Claim the invite first, conditionally, so two people racing for one link can't
    // both become the partner: only the update that still sees accepted_by = null wins.
    const { data: claimed, error: ie } = await admin.from("partner_invites").update({ accepted_by: userId }).eq("token", token).is("accepted_by", null).select("token");
    if (ie) throw new Error(`invite update failed: ${ie.code}`);
    if (!claimed || claimed.length === 0) return { ok: false as const, reason: "used", message: "This invite has already been used by someone else." };
  }
  const { error: pe } = await admin.from("profiles").update({ role: "partner", learner_id: check.learnerId, updated_at: new Date().toISOString() }).eq("id", userId);
  if (pe) throw new Error(`profile update failed: ${pe.code}`);
  return { ok: true as const, learnerId: check.learnerId };
});
