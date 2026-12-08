/**
 * The daily News Desk job, shared by the Vercel Cron route and /api/news/today.
 *
 *   live (Anthropic key):  ingest feeds → grade 3 stories with Claude → store
 *   mock (no key):         3 of the 6 built-in sample stories, rotated by date
 *
 * Idempotent per news day (UTC date): if today's items already exist in Supabase (or
 * in this instance's memory) they are returned as-is, so a duplicated cron delivery
 * or a page load after the cron never pays for grading twice. Concurrent calls in
 * one instance share a single in-flight promise (a cheap lock); across instances the
 * upsert on the unique url keeps the table consistent.
 */
import "server-only";
import { createHash } from "node:crypto";
import { NewsItem } from "@/lib/schemas";
import { getAdminClient } from "../db/supabase";
import { textProviderIsLive } from "../ai/text";
import { ingest, type FetchFn } from "./ingest";
import { gradeStory } from "./grade";
import { samplesForDate } from "./samples";
import type { RawStory } from "./text";

export type DailyResult = {
  date: string;
  items: NewsItem[];
  mode: "live" | "mock";
  source: "cache" | "db" | "generated";
  stats?: { candidates: number; sourcesOk: string[]; sourcesFailed: string[]; graded: number; filledWithSamples: number };
};

/** News day = UTC date, matching the cron schedule (vercel.json, UTC). */
export function newsDate(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

const memory = new Map<string, NewsItem[]>();
const inFlight = new Map<string, Promise<DailyResult>>();

export function _resetNewsCache() { memory.clear(); inFlight.clear(); }

export function storyId(date: string, url: string): string {
  return `${date}-${createHash("sha256").update(url).digest("hex").slice(0, 12)}`;
}

export function toNewsItem(date: string, s: RawStory, graded: NewsItem["graded"]): NewsItem {
  return NewsItem.parse({
    id: storyId(date, s.url),
    source: s.outlet,
    outletType: s.outletType,
    url: s.url,
    title: s.title,
    publishedAt: s.publishedAt,
    topic: s.topic,
    originalExcerpt: s.excerpt,
    graded,
  });
}

// ─── Supabase persistence (admin client: the cron runs without a user) ──────

type NewsRow = {
  id: string; source: string; outlet_type: string; url: string; title: string; published_at: string | null;
  topic: string | null; original_excerpt: string | null; graded_versions: unknown; questions?: unknown;
};

export function rowToItem(r: NewsRow): NewsItem | null {
  const parsed = NewsItem.safeParse({
    id: r.id, source: r.source, outletType: r.outlet_type, url: r.url, title: r.title,
    publishedAt: r.published_at ?? new Date(0).toISOString(), topic: r.topic, originalExcerpt: r.original_excerpt ?? "",
    graded: r.graded_versions,
  });
  return parsed.success ? parsed.data : null;
}

export function itemToRow(i: NewsItem): NewsRow {
  return {
    id: i.id, source: i.source, outlet_type: i.outletType, url: i.url, title: i.title, published_at: i.publishedAt,
    topic: i.topic, original_excerpt: i.originalExcerpt, graded_versions: i.graded,
    // Questions are also stored flat, so the weekly report can query them without unpacking.
    questions: i.graded.map((g) => ({ level: g.level, questions: g.questions })),
  };
}

export async function loadNewsForDate(date: string): Promise<NewsItem[]> {
  const admin = getAdminClient();
  if (!admin) return memory.get(date) ?? [];
  const { data, error } = await admin.from("news_items").select("*").like("id", `${date}-%`).order("id");
  if (error || !data) return memory.get(date) ?? [];
  return (data as NewsRow[]).map(rowToItem).filter((x): x is NewsItem => x !== null);
}

/** Most recent stored items (used when today's run hasn't happened yet). */
export async function loadLatestNews(limit = 3): Promise<NewsItem[]> {
  const admin = getAdminClient();
  if (!admin) {
    const last = [...memory.keys()].sort().pop();
    return last ? memory.get(last)! : [];
  }
  const { data } = await admin.from("news_items").select("*").order("created_at", { ascending: false }).limit(limit);
  return ((data ?? []) as NewsRow[]).map(rowToItem).filter((x): x is NewsItem => x !== null);
}

async function recentUrls(): Promise<string[]> {
  const admin = getAdminClient();
  if (!admin) return [...memory.values()].flat().map((i) => i.url);
  const { data } = await admin.from("news_items").select("url").order("created_at", { ascending: false }).limit(300);
  return ((data ?? []) as { url: string }[]).map((r) => r.url);
}

async function saveNews(items: NewsItem[]): Promise<void> {
  const admin = getAdminClient();
  if (!admin || items.length === 0) return;
  const { error } = await admin.from("news_items").upsert(items.map(itemToRow), { onConflict: "url" });
  if (error) console.error("[news.save]", error.message);
}

// ─── The job ─────────────────────────────────────────────────────────────────

async function generate(date: string, fetchFn?: FetchFn): Promise<DailyResult> {
  if (!textProviderIsLive()) {
    // Mock mode: no key, so no grading and no network. Samples keep the desk useful.
    return { date, items: samplesForDate(date), mode: "mock", source: "generated" };
  }
  const seen = await recentUrls();
  // Ask for a few spares: a story whose grading fails its checks is replaced by the next.
  const res = await ingest({ n: 5, seenUrls: seen, fetchFn });
  const items: NewsItem[] = [];
  let graded = 0;
  for (const story of res.picked) {
    if (items.length >= 3) break;
    try {
      const pair = await gradeStory(story);
      if (!pair) continue;
      items.push(toNewsItem(date, story, [pair.b1, pair.b2]));
      graded++;
    } catch (err) {
      // Budget exceeded or provider error: stop paying, fill with samples below.
      console.error("[news.grade]", err instanceof Error ? err.message : "error");
      break;
    }
  }
  const fill = 3 - items.length;
  if (fill > 0) items.push(...samplesForDate(date, 6).filter((s) => !items.some((i) => i.topic === s.topic)).slice(0, fill));
  if (items.length < 3) items.push(...samplesForDate(date, 6).filter((s) => !items.some((i) => i.id === s.id)).slice(0, 3 - items.length));
  return {
    date, items, mode: "live", source: "generated",
    stats: { candidates: res.candidates, sourcesOk: res.sourcesOk, sourcesFailed: res.sourcesFailed, graded, filledWithSamples: fill },
  };
}

/** Run (or reuse) the day's News Desk. Safe to call many times per day. */
export async function runDailyNews(opts: { date?: string; fetchFn?: FetchFn; force?: boolean } = {}): Promise<DailyResult> {
  const date = opts.date ?? newsDate();
  const mode = textProviderIsLive() ? "live" : "mock";
  if (!opts.force) {
    const cached = memory.get(date);
    if (cached && cached.length >= 3) return { date, items: cached, mode, source: "cache" };
    const stored = await loadNewsForDate(date);
    if (stored.length >= 3) { memory.set(date, stored); return { date, items: stored, mode, source: "db" }; }
  }
  const pending = inFlight.get(date);
  if (pending) return pending;
  const p = (async () => {
    const result = await generate(date, opts.fetchFn);
    memory.set(date, result.items);
    await saveNews(result.items);
    return result;
  })().finally(() => inFlight.delete(date));
  inFlight.set(date, p);
  return p;
}
