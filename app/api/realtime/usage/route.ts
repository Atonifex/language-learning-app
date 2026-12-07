/**
 * POST /api/realtime/usage { seconds, premium? } → records realtime minutes with the
 * cost guard at hang-up (the client secret itself is free; minutes are what cost).
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { env } from "@/server/env";
import { recordCall } from "@/server/ai/budget";

const Body = z.object({ seconds: z.number().min(0).max(3600), premium: z.boolean().optional(), mode: z.enum(["live", "mock"]).default("live") });

export const POST = jsonRoute({ name: "realtime.usage", schema: Body, perMinute: 20 }, async (b) => {
  if (b.mode === "mock" || !env.openaiKey) return { recorded: false };
  const model = b.premium ? env.realtimePremiumModel : env.realtimeModel;
  const rec = await recordCall({ route: "realtime.minutes", provider: "openai", model, inputUnits: 0, outputUnits: 0, units: { minutes: b.seconds / 60 }, latencyMs: 0, ok: true });
  return { recorded: true, estCostUsd: rec.estCostUsd };
});
