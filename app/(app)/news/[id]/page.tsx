"use client";
/** One News Desk story: the graded reader, questions and Narrator discussion. */
import Link from "next/link";
import { useParams } from "next/navigation";
import { Card } from "@/components/ui/primitives";
import { NewsReader } from "@/components/news/reader";
import { useNewsItem } from "@/components/news/news-store";

export default function NewsStoryPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id ?? "");
  const { data, isLoading } = useNewsItem(id);
  return (
    <div className="space-y-4">
      <Link href="/news" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink">← News Desk</Link>
      {isLoading && <Card><p className="text-ink-soft">Opening the story…</p></Card>}
      {!isLoading && !data && <Card><p className="text-ink">This story isn&apos;t saved on this phone any more. Go back for today&apos;s stories.</p></Card>}
      {data && <NewsReader item={data} />}
    </div>
  );
}
