"use client";
/**
 * Rank goals by tapping them in order (spec 6.1: "rank goals"). The list always holds
 * all five in some order; each tap moves the tapped goal to the next rank (first tap
 * → #1, second → #2…), so a few taps give a full ranking and nothing can be left
 * half-ranked. ↑ nudges a goal up one place; "Start over" restarts the tapping.
 */
import { useState } from "react";
import { clsx } from "clsx";
import { haptic } from "@/components/ui/primitives";
import type { Profile } from "@/lib/schemas";

type GoalId = Profile["goals"][number];

export const GOAL_LABEL: Record<GoalId, { zh: string; en: string; icon: string }> = {
  family: { zh: "见家人", en: "Family", icon: "🏡" },
  travel: { zh: "旅行", en: "Travel", icon: "🧳" },
  business: { zh: "生意", en: "Business", icon: "💼" },
  social_media: { zh: "社交媒体", en: "Social media", icon: "📱" },
  news: { zh: "新闻", en: "News", icon: "📰" },
};
const ALL: GoalId[] = ["family", "travel", "business", "social_media", "news"];

/** Pure: put `goal` at rank `k` (0-based), keeping the others' relative order. */
export function placeAt(order: GoalId[], goal: GoalId, k: number): GoalId[] {
  const rest = order.filter((g) => g !== goal);
  return [...rest.slice(0, k), goal, ...rest.slice(k)];
}

export function GoalRanker({ value, onChange }: { value: GoalId[]; onChange: (v: GoalId[]) => void }) {
  // Goals tapped so far in this visit; the next tap takes rank `tapped.length + 1`.
  const [tapped, setTapped] = useState<GoalId[]>([]);
  const order = [...value, ...ALL.filter((g) => !value.includes(g))];

  const tap = (g: GoalId) => {
    if (tapped.includes(g)) return;
    haptic();
    const k = tapped.length;
    setTapped([...tapped, g]);
    onChange(placeAt(order, g, k));
  };

  const up = (g: GoalId) => {
    const i = order.indexOf(g);
    if (i <= 0) return;
    haptic();
    onChange(placeAt(order, g, i - 1));
  };

  return (
    <div className="space-y-2" data-testid="goal-ranker">
      <ol className="space-y-2">
        {order.map((g, i) => (
          <li key={g} className={clsx("flex items-center gap-2 rounded-2xl border transition", tapped.includes(g) ? "border-accent bg-accent-tint" : "border-line bg-paper")}>
            <button type="button" onClick={() => tap(g)} className="flex min-h-12 flex-1 items-center gap-3 px-3 text-left" data-testid={`goal-${g}`} aria-label={`${GOAL_LABEL[g].en}, rank ${i + 1}`}>
              <span className={clsx("grid h-8 w-8 place-items-center rounded-full text-base font-bold", tapped.includes(g) ? "bg-accent text-white" : "bg-canvas text-ink")}>{i + 1}</span>
              <span aria-hidden className="text-xl">{GOAL_LABEL[g].icon}</span>
              <span className="text-lg font-semibold text-ink">{GOAL_LABEL[g].en}</span>
              <span lang="zh-CN" className="zh text-base text-ink-soft">{GOAL_LABEL[g].zh}</span>
            </button>
            <button type="button" onClick={() => up(g)} disabled={i === 0} className="grid min-h-11 min-w-11 place-items-center rounded-full text-lg text-accent-ink disabled:opacity-30" aria-label={`Move ${GOAL_LABEL[g].en} up`}>↑</button>
          </li>
        ))}
      </ol>
      {tapped.length > 0 && (
        <button type="button" className="min-h-11 text-base font-semibold text-accent-ink" onClick={() => setTapped([])}>Start over</button>
      )}
    </div>
  );
}
