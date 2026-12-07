/**
 * GET /api/cron/news: the daily News Desk job (Vercel Cron, schedule in vercel.json,
 * UTC). Vercel sends `Authorization: Bearer $CRON_SECRET`; anything else gets 401, so
 * nobody can make us pay for grading by hitting the URL. The job is idempotent per
 * day (server/news/daily.ts), because Vercel may deliver a cron more than once.
 * `/api/cron/` is excluded from the auth proxy matcher (cron does not follow redirects).
 */
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { runDailyNews } from "@/server/news/daily";

export const dynamic = "force-dynamic"; // never cache: a cached response would skip the job
export const maxDuration = 300;

function authorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(header);
  // Constant-time compare so the secret can't be guessed byte by byte from timing.
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export async function GET(request: NextRequest) {
  if (!authorized(request.headers.get("authorization"), env.cronSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const force = new URL(request.url).searchParams.get("force") === "1";
    const r = await runDailyNews({ force });
    return Response.json({
      ok: true,
      date: r.date,
      mode: r.mode,
      source: r.source,
      count: r.items.length,
      ids: r.items.map((i) => i.id),
      stats: r.stats ?? null,
    });
  } catch (err) {
    console.error("[cron.news]", err instanceof Error ? err.message : "error");
    return Response.json({ ok: false, error: "news_job_failed" }, { status: 500 });
  }
}
