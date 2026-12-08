"use client";
/**
 * Step 1, warm-up review: the M1 review session (mixed card types, generation before
 * reveal, instant feedback, suggested ratings, rewards) over a queue sized to the
 * step's minutes. Resume: lib/session/warmup keeps the queue ids and skips the cards
 * already reviewed, so a reload continues with the next card.
 */
import { useEffect, useState } from "react";
import { ReviewSessionView } from "@/components/cards/review-session";
import type { SessionItem } from "@/lib/srs/queue";
import { resumeWarmup, startWarmup, warmupResult, type WarmupState } from "@/lib/session/warmup";
import { WarmupPayload } from "@/lib/session/types";
import type { StepProps } from "./types";

export function WarmupStep({ step, state, save, done }: StepProps<WarmupState>) {
  const payload = WarmupPayload.parse(step.payload);
  const [items, setItems] = useState<SessionItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = state.cardIds && state.startedAt ? { cardIds: state.cardIds, startedAt: state.startedAt } : null;
      let list: SessionItem[];
      let s: WarmupState;
      if (saved) {
        s = saved;
        list = await resumeWarmup(saved);
      } else {
        const started = await startWarmup(payload.minutes);
        s = started.state;
        list = started.items;
        save(s);
      }
      if (!alive) return;
      if (list.length === 0) { done(await warmupResult(s)); return; }
      setItems(list);
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- build the queue once per step mount

  if (!items) return <div className="h-64 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Building your warm-up" />;
  return (
    <div className="space-y-3" data-testid="warmup-step">
      <p className="text-base text-ink-soft">{items.length} card{items.length === 1 ? "" : "s"} to go, mixed types. Answer before you look.</p>
      <ReviewSessionView items={items} onDone={() => void (async () => done(await warmupResult({ cardIds: state.cardIds ?? [], startedAt: state.startedAt ?? new Date(0).toISOString() })))()} doneHref="/session" />
    </div>
  );
}
