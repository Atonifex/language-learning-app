"use client";
/** One story in the News Desk list: headline, outlet type, topic and a level hint. */
import Link from "next/link";
import type { NewsItem } from "@/lib/schemas";
import { Card, Chip } from "@/components/ui/primitives";
import { OUTLET_LABEL, TOPIC_LABEL, isSampleStory } from "./labels";

export function StoryCard({ item, done }: { item: NewsItem; done?: boolean }) {
  const b1 = item.graded.find((g) => g.level === "B1") ?? item.graded[0]!;
  return (
    <Link href={`/news/${encodeURIComponent(item.id)}`} className="block rounded-3xl focus-visible:outline-none">
      <Card className="space-y-3 transition hover:border-accent active:scale-[0.99]">
        <div className="flex flex-wrap gap-2">
          <Chip tone="blue">{OUTLET_LABEL[item.outletType]}</Chip>
          <Chip>{TOPIC_LABEL[item.topic]}</Chip>
          {isSampleStory(item) && <Chip tone="gold">Sample</Chip>}
          {done && <Chip tone="green">Done ✓</Chip>}
        </div>
        <h2 lang="zh-CN" className="zh text-xl font-bold leading-snug text-ink">{b1.title}</h2>
        <p className="text-sm text-ink-soft">
          {isSampleStory(item) ? "Primer practice story" : item.source} · {new Date(item.publishedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </p>
      </Card>
    </Link>
  );
}
