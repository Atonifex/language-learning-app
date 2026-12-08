/**
 * POST /api/realtime/usage { ticket, seconds } → settles a live session at hang-up.
 *
 * The mint already charged the worst case (a full 15-minute session). This route
 * refunds the unused part, and only for a valid server-signed ticket, once per ticket,
 * for at most the time since the mint. The client can't inflate spend (no ticket, no
 * record) and can't erase it (the refund can't exceed the reservation). Security
 * audit H1/H2: the old version trusted client-reported seconds and the model choice.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { recordCall } from "@/server/ai/budget";
import { estimateCost } from "@/server/ai/pricing";
import { verifyToken } from "@/server/security/keys";
import { billableSeconds, type UsageTicket } from "@/server/realtime/openai";

const Body = z.object({ ticket: z.string().max(2000).optional(), seconds: z.number().min(0).max(3600), mode: z.enum(["live", "mock"]).default("live") });

// Fast path for replays on this instance; the DB unique index covers the others.
const settled = new Set<string>();
const TICKET_TTL_MS = 2 * 60 * 60 * 1000;

export const POST = jsonRoute({ name: "realtime.usage", schema: Body, perMinute: 20 }, async (b) => {
  if (b.mode === "mock" || !b.ticket) return { recorded: false };
  const t = verifyToken<UsageTicket>("realtime-usage", b.ticket);
  if (!t || Date.now() - t.mintedAt > TICKET_TTL_MS || settled.has(t.id)) return { recorded: false };
  settled.add(t.id);
  if (settled.size > 10_000) settled.clear();
  const seconds = billableSeconds(t, b.seconds);
  const actual = estimateCost(t.model, { minutes: seconds / 60 });
  const refund = Math.min(0, actual - t.reservedUsd); // never positive: the reservation was the max
  // `ref` makes the settlement single-use across ALL instances (unique index in ai_calls).
  const rec = await recordCall({ route: "realtime.settle", provider: "openai", model: t.model, inputUnits: 0, outputUnits: 0, estCostUsd: refund, latencyMs: 0, ok: true, ref: `ticket:${t.id}` });
  if (rec.duplicate) return { recorded: false };
  return { recorded: true, estCostUsd: actual };
});
