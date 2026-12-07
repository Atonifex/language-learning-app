"use client";
/**
 * News Desk (spec 6.9): today's three graded stories, cached on the phone for
 * offline reading. Earlier days stay available below.
 */
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/local/db";
import { Card, SectionTitle } from "@/components/ui/primitives";
import { StoryCard } from "@/components/news/story-card";
import { earlierNews, useTodayNews } from "@/components/news/news-store";

function useDoneIds() {
  return useQuery({
    queryKey: ["news", "done"],
    queryFn: async () => {
      const rows = await db().attempts.where("context").equals("news").toArray();
      return new Set(rows.filter((r) => r.ref?.endsWith(":discuss")).map((r) => r.ref!.split(":").slice(1, -1).join(":")));
    },
  });
}

export default function NewsPage() {
  const { data, isLoading } = useTodayNews();
  const earlier = useQuery({ queryKey: ["news", "earlier", data?.items.map((i) => i.id).join()], queryFn: earlierNews, enabled: !!data });
  const done = useDoneIds();

  return (
    <div className="space-y-4">
      <div>
        <Link href="/more" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink">← More</Link>
        <h1 className="text-2xl font-extrabold">News Desk <span className="zh text-ink-soft">新闻</span></h1>
        <p className="text-ink-soft">Three real stories a day, retold at your level. Tap any word to define it.</p>
      </div>

      {data?.offline && <p role="status" className="rounded-2xl bg-warn-tint p-3 text-warn">You&apos;re offline: showing the stories saved on this phone.</p>}
      {data?.mock && <p className="rounded-2xl bg-gold-tint p-3 text-gold">Mock mode: these are Primer&apos;s practice stories. Real headlines arrive once the AI key is set.</p>}
      {data?.stale && !data.offline && <p className="rounded-2xl bg-canvas p-3 text-ink-soft">Today&apos;s stories aren&apos;t ready yet, so here are the latest ones.</p>}

      {isLoading && <Card><p className="text-ink-soft">Fetching today&apos;s stories…</p></Card>}
      {data && data.items.length === 0 && <Card><p className="text-ink">No stories saved yet. Connect once and they&apos;ll be kept for offline reading.</p></Card>}
      <div className="space-y-3">
        {data?.items.map((item) => <StoryCard key={item.id} item={item} done={done.data?.has(item.id)} />)}
      </div>

      {earlier.data && earlier.data.length > 0 && (
        <section>
          <SectionTitle>Earlier</SectionTitle>
          <div className="space-y-3">{earlier.data.slice(0, 9).map((item) => <StoryCard key={item.id} item={item} done={done.data?.has(item.id)} />)}</div>
        </section>
      )}
    </div>
  );
}
