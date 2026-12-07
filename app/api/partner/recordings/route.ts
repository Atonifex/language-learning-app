/**
 * POST /api/partner/recordings → register a recording the partner just uploaded to
 * Storage at `${learnerId}/partner/<id>.wav` (the browser uploads directly; the
 * storage policy in 20261208000000_partner_storage.sql allows exactly that folder).
 * Insert goes through her own session, so the RLS policy "partner records" applies.
 */
import { z } from "zod";
import { HttpError, jsonRoute } from "@/server/http/route";
import { requirePartner } from "../_lib/context";
import { isPartnerAudioPath } from "../_lib/invites";

const Body = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  sentence: z.string().min(1).max(200),
  path: z.string().max(200),
  notes: z.string().max(300).optional(), // e.g. "line:meet-the-family/ch-1-1/b3"
});

export const POST = jsonRoute({ name: "partner.recordings", schema: Body, perMinute: 30 }, async (b) => {
  const { sb, userId, learnerId } = await requirePartner();
  if (!isPartnerAudioPath(b.path, learnerId)) throw new HttpError(400, "bad_path");
  const { error } = await sb.from("partner_recordings").upsert({ id: b.id, owner_id: learnerId, recorded_by: userId, sentence: b.sentence, audio_url: b.path, notes: b.notes ?? null });
  if (error) throw new Error(`recording insert failed: ${error.code}`);
  return { ok: true };
});
