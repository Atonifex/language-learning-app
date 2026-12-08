/**
 * GET /api/status → which providers are live or mocked, plus today's and this month's
 * AI spend against the caps. Drives the "mock mode" badge and the Settings spend panel.
 * Spend and recent calls are shown to the owner only (security audit L7); the proxy
 * sets the owner header after stripping any client-sent copy.
 */
import { NextResponse } from "next/server";
import { providerStatus } from "@/server/env";
import { getSpend, recentCalls } from "@/server/ai/budget";
import { checkRate } from "@/server/http/route";
import { OWNER_HEADER } from "@/server/http/access";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = checkRate(req, "status", 60);
  if (limited) return limited;
  if (req.headers.get(OWNER_HEADER) !== "1") return NextResponse.json({ providers: providerStatus() });
  const spend = await getSpend();
  return NextResponse.json({
    providers: providerStatus(),
    spend,
    recent: recentCalls(10).map((c) => ({ route: c.route, model: c.model, usd: c.estCostUsd, ms: c.latencyMs, ok: c.ok, at: c.createdAt })),
  });
}
