/**
 * News Desk ingestion: fetch every feed in parallel (each with a timeout and a size
 * cap), parse, clean, classify, de-duplicate and pick three stories with topic
 * balance. A failing feed is skipped for the day; it never fails the whole run.
 *
 * Why a byte cap: a feed is untrusted input. A huge or endless response must not
 * exhaust the function's memory or time budget, so we stop reading at MAX_FEED_BYTES.
 * Why we detect the charset: some mainland feeds (e.g. CCTV) are GBK, not UTF-8.
 */
import "server-only";
import { FEED_SOURCES, type FeedSource } from "./sources";
import { parseFeed } from "./parse";
import { dedupeStories, pickDaily, type RawStory } from "./text";

export const FEED_TIMEOUT_MS = 8_000;
export const MAX_FEED_BYTES = 1_500_000;

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/** Read a response body up to `max` bytes; returns null when the cap is exceeded. */
export async function readCapped(res: Response, max = MAX_FEED_BYTES): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > max) return null;
  if (!res.body) return new Uint8Array(await res.arrayBuffer()).slice(0, max);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

/** Decode bytes using the charset from the header or the XML declaration (UTF-8 default). */
export function decodeFeed(bytes: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 200));
  const charset = (contentType?.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/encoding=["']([\w-]+)["']/i)?.[1] ?? "utf-8").toLowerCase();
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

export async function fetchFeed(src: FeedSource, fetchFn: FetchFn = fetch): Promise<RawStory[]> {
  try {
    const res = await fetchFn(src.url, {
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      headers: { "user-agent": "PrimerNewsDesk/1.0 (personal language-learning reader; links back to source)", accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9" },
      redirect: "follow",
      cache: "no-store",
    });
    if (!res.ok) return [];
    const bytes = await readCapped(res);
    if (!bytes) return [];
    return parseFeed(decodeFeed(bytes, res.headers.get("content-type")), src);
  } catch {
    return []; // timeout, DNS, TLS: skip this source today
  }
}

export type IngestResult = { picked: RawStory[]; candidates: number; sourcesOk: string[]; sourcesFailed: string[] };

/**
 * Fetch all feeds and pick `n` stories. `seenUrls` are stories already used on
 * earlier days, so the desk never repeats itself. Only stories from the last 3 days
 * are considered, so a stale feed can't push old news.
 */
export async function ingest(opts: { n?: number; seenUrls?: string[]; now?: Date; fetchFn?: FetchFn; sources?: FeedSource[] } = {}): Promise<IngestResult> {
  const sources = opts.sources ?? FEED_SOURCES;
  const now = opts.now ?? new Date();
  const results = await Promise.all(sources.map(async (s) => ({ s, items: await fetchFeed(s, opts.fetchFn) })));
  const cutoff = now.getTime() - 3 * 24 * 3_600_000;
  const all = results
    .flatMap((r) => r.items)
    .filter((x) => { const t = Date.parse(x.publishedAt); return t >= cutoff && t <= now.getTime() + 3_600_000; })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const unique = dedupeStories(all, opts.seenUrls ?? []);
  const weights = Object.fromEntries(sources.map((s) => [s.id, s.weight ?? 1]));
  return {
    picked: pickDaily(unique, opts.n ?? 3, weights),
    candidates: unique.length,
    sourcesOk: results.filter((r) => r.items.length > 0).map((r) => r.s.id),
    sourcesFailed: results.filter((r) => r.items.length === 0).map((r) => r.s.id),
  };
}
