/**
 * GET /api/status → which providers are live or mocked, plus today's and this month's
 * AI spend against the caps. Drives the "mock mode" badge and the Settings spend panel.
 */
import { NextResponse } from "next/server";
import { providerStatus } from "@/server/env";
import { getSpend, recentCalls } from "@/server/ai/budget";
import { checkRate } from "@/server/http/route";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = checkRate(req, "status", 60);
  if (limited) return limited;
  const spend = await getSpend();
  return NextResponse.json({
    providers: providerStatus(),
    spend,
    recent: recentCalls(10).map((c) => ({ route: c.route, model: c.model, usd: c.estCostUsd, ms: c.latencyMs, ok: c.ok, at: c.createdAt })),
  });
}
