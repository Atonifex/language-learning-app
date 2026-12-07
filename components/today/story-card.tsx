"use client";
/**
 * The current story card: where he is, and the cliffhanger that pulls him back
 * (design principle 2: engagement through story, not streak guilt).
 */
import Link from "next/link";
import { ProgressBar } from "@/components/ui/primitives";
import type { StoryCard } from "@/lib/session/today";

export function TodayStoryCard({ card, fill }: { card: StoryCard | null; fill: (s: string) => string }) {
  if (!card) return <div className="h-32 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Loading your story" />;
  const pull = card.cliffhanger ?? (card.started ? card.hook : card.tagline);
  return (
    <Link href={`/story/${card.slug}`} className="block rounded-3xl bg-ink p-5 text-white shadow-sm active:scale-[0.99]" data-testid="today-story">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold uppercase tracking-wide text-gold-tint">{card.complete ? "Story complete" : card.started ? "Your story" : "Your first story"}</span>
        <span className="text-sm font-semibold text-line">{card.chaptersDone}/{card.chapterCount} chapters</span>
      </div>
      <h2 className="mt-1 text-xl font-extrabold"><span className="zh">{fill(card.title.zh)}</span> · {fill(card.title.en)}</h2>
      <p className="text-base text-line"><span className="zh">第{card.chapterNumber}章 {fill(card.chapterTitle.zh)}</span> · {fill(card.chapterTitle.en)}</p>
      {pull && <p className="mt-2 text-base italic">{card.cliffhanger ? "Last time… " : ""}{fill(pull)}</p>}
      <ProgressBar value={card.chaptersDone} max={Math.max(1, card.chapterCount)} label="Story progress" className="mt-3" />
    </Link>
  );
}
