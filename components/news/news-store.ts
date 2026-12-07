/**
 * Client data access for the News Desk: fetch today's stories, cache them in
 * IndexedDB (db().news) so the desk works offline (subway, plane), and record every
 * answer and discussion turn as an attempt so progress and the can-do checklist can
 * see them.
 */
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { NewsItem } from "@/lib/schemas";
import { db, localWrite, newId, type Attempt } from "@/lib/local/db";
import { getJson } from "@/lib/client/api";

const TodayResponse = z.object({ date: z.string(), items: z.array(NewsItem), mock: z.boolean().default(false), stale: z.boolean().default(false) });
export type TodayNews = { items: NewsItem[]; mock: boolean; stale: boolean; offline: boolean };

/** Ids start with the news date (YYYY-MM-DD), so the newest day sorts last. */
export function newsDay(item: Pick<NewsItem, "id">): string {
  return item.id.slice(0, 10);
}

export async function cachedNews(): Promise<NewsItem[]> {
  const all = await db().news.toArray();
  const last = all.map(newsDay).sort().pop();
  return last ? all.filter((i) => newsDay(i) === last) : [];
}

export async function fetchTodayNews(): Promise<TodayNews> {
  try {
    const res = await getJson("/api/news/today", TodayResponse);
    await db().news.bulkPut(res.items);
    // Keep about two weeks of stories for offline re-reading; older ones go.
    const keep = new Set((await db().news.toArray()).map(newsDay).sort().slice(-14));
    await db().news.filter((i) => !keep.has(newsDay(i))).delete();
    return { items: res.items, mock: res.mock, stale: res.stale, offline: false };
  } catch {
    return { items: await cachedNews(), mock: false, stale: true, offline: true };
  }
}

export function useTodayNews() {
  return useQuery({ queryKey: ["news", "today"], queryFn: fetchTodayNews, staleTime: 30 * 60_000 });
}

export function useNewsItem(id: string) {
  return useQuery({
    queryKey: ["news", "item", id],
    queryFn: async () => (await db().news.get(id)) ?? (await fetchTodayNews()).items.find((i) => i.id === id) ?? null,
  });
}

/** Earlier days' stories kept on the phone, newest first (for "Earlier"). */
export async function earlierNews(): Promise<NewsItem[]> {
  const all = await db().news.toArray();
  const days = [...new Set(all.map(newsDay))].sort();
  const latest = days.pop();
  return all.filter((i) => newsDay(i) !== latest).sort((a, b) => b.id.localeCompare(a.id));
}

export async function recordAnswer(item: NewsItem, level: string, qIndex: number, chosen: string, correct: boolean): Promise<void> {
  const q = item.graded.find((g) => g.level === level)?.questions[qIndex];
  const a: Attempt = { id: newId("att"), context: "news", prompt: q?.q ?? "", responseText: chosen, scores: { correct: correct ? 1 : 0 }, ref: `news:${item.id}:q${qIndex + 1}`, createdAt: new Date().toISOString() };
  await localWrite("attempts", a);
}

export async function recordDiscussionTurn(item: NewsItem, prompt: string, text: string, viaVoice: boolean): Promise<Attempt> {
  const a: Attempt = { id: newId("att"), context: "news", prompt, responseText: text, transcript: viaVoice ? text : undefined, ref: `news:${item.id}:discuss`, createdAt: new Date().toISOString() };
  await localWrite("attempts", a);
  return a;
}

/** Which questions he has already answered for this story (to restore state on revisit). */
export async function answeredQuestions(itemId: string): Promise<Record<string, { chosen: string; correct: boolean }>> {
  const rows = await db().attempts.where("context").equals("news").filter((a) => (a.ref ?? "").startsWith(`news:${itemId}:q`)).toArray();
  const out: Record<string, { chosen: string; correct: boolean }> = {};
  for (const r of rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) out[r.ref!.split(":").pop()!] = { chosen: r.responseText, correct: (r.scores?.correct ?? 0) === 1 };
  return out;
}
