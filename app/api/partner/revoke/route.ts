/**
 * POST /api/partner/revoke → the LEARNER ends Partner Mode (security audit M2).
 * Turns his partner's account back into a plain account (role learner, no learner_id),
 * which removes every RLS grant that depended on is_partner_of(), and deletes his
 * invites so an old link can't be accepted again. Her past recordings and ratings stay
 * (they are his data); he can delete them separately.
 *
 * Uses the admin client because profiles.role/learner_id can only be changed by the
 * server (trigger protect_profile_role).
 */
import { z } from "zod";
import { HttpError, jsonRoute } from "@/server/http/route";
import { getAdminClient } from "@/server/db/supabase";
import { requireLearner } from "../_lib/context";

export const POST = jsonRoute({ name: "partner.revoke", schema: z.object({}).passthrough(), perMinute: 5 }, async () => {
  const { userId } = await requireLearner();
  const admin = getAdminClient();
  if (!admin) throw new HttpError(503, "cloud_not_configured");
  const { data, error } = await admin.from("profiles").update({ role: "learner", learner_id: null, updated_at: new Date().toISOString() })
    .eq("learner_id", userId).eq("role", "partner").select("id");
  if (error) throw new Error(`revoke failed: ${error.code}`);
  const { error: ie } = await admin.from("partner_invites").delete().eq("learner_id", userId);
  if (ie) throw new Error(`invite cleanup failed: ${ie.code}`);
  return { ok: true as const, removed: (data ?? []).length };
});
