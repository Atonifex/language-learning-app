/**
 * GET /api/news/today → today's 3 News Desk stories.
 * Order of preference: today's stored items (cron already ran) → generate now
 * (mock samples with no key; live grading only if nothing is stored yet, which is
 * idempotent and budget-guarded) → the latest stored items marked stale.
 * The client caches the result in IndexedDB (db().news) for offline reading.
 */
import { NextResponse } from "next/server";
import { checkRate } from "@/server/http/route";
import { loadLatestNews, newsDate, runDailyNews } from "@/server/news/daily";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limited = checkRate(req, "news.today", 30);
  if (limited) return limited;
  const date = newsDate();
  try {
    const r = await runDailyNews({ date });
    return NextResponse.json({ date, items: r.items, mock: r.mode === "mock", stale: false });
  } catch (err) {
    console.error("[news.today]", err instanceof Error ? err.message : "error");
    const latest = await loadLatestNews().catch(() => []);
    if (latest.length > 0) return NextResponse.json({ date, items: latest, mock: false, stale: true });
    return NextResponse.json({ error: "news_unavailable" }, { status: 503 });
  }
}
