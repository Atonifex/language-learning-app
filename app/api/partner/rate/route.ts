/**
 * POST /api/partner/rate → the partner's verdict on one attempt (or one accent-check
 * passage): sounds native / a bit off / very off, an optional checklist of what
 * sounded foreign, free text and an optional voice note already uploaded to her
 * partner folder. Stored in partner_ratings under her own session (RLS "partner
 * rates"). The learner's app pulls these and adds them to his error log with high
 * confidence (lib/progress/partner-merge.ts), because a native ear beats any model.
 */
import { z } from "zod";
import { ACCENT_CHECKLIST_KEYS } from "@/lib/progress/partner-merge";
import { HttpError, jsonRoute } from "@/server/http/route";
import { requirePartner } from "../_lib/context";
import { isPartnerAudioPath } from "../_lib/invites";

const Body = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  attemptId: z.string().max(100),
  rating: z.enum(["native", "bit_off", "very_off"]),
  kind: z.enum(["attempt", "accent_check"]).default("attempt"),
  checklist: z.array(z.enum(ACCENT_CHECKLIST_KEYS)).max(3).default([]),
  note: z.string().max(500).optional(),
  audioPath: z.string().max(200).optional(),
});

export const POST = jsonRoute({ name: "partner.rate", schema: Body, perMinute: 60 }, async (b) => {
  const { sb, userId, learnerId } = await requirePartner();
  if (b.audioPath && !isPartnerAudioPath(b.audioPath, learnerId)) throw new HttpError(400, "bad_path");
  const { error } = await sb.from("partner_ratings").insert({
    id: b.id, owner_id: learnerId, rated_by: userId, attempt_id: b.attemptId, rating: b.rating,
    checklist: { kind: b.kind, items: b.checklist }, note: b.note ?? null, audio_url: b.audioPath ?? null,
  });
  if (error) throw new Error(`rating insert failed: ${error.code}`);
  return { ok: true };
});
