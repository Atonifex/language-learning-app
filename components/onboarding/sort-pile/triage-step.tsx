"use client";
/**
 * Step 3: swipe triage for the middle band, about 2 s a word with audio:
 *   → right = know it cold (no card)   ↑ up = fuzzy (card)
 *   ← left  = new and I want it (card) ↓ down = don't care (ignored)
 * Relevant words (family, travel, food, business, feelings, personal decks) come first.
 * Stoppable anytime; the position is saved after every swipe.
 */
import { clsx } from "clsx";
import { useEffect, useRef, useState } from "react";
import { Button, Chip, haptic, ProgressBar } from "@/components/ui/primitives";
import { useSwipe, type SwipeDir } from "@/components/cards/use-swipe";
import { speak } from "@/lib/audio/speak";
import type { LexiconEntry } from "@/lib/local/db";
import { playSwipe } from "@/lib/rewards/sounds";
import { SWIPE_MEANING, topicsFor, type Swipe } from "@/lib/pleco/triage";

const ROUND = 300;

const HINT: Record<SwipeDir, { label: string; cls: string }> = {
  right: { label: "Know it cold", cls: "bg-good text-white" },
  up: { label: "Fuzzy → card", cls: "bg-warn text-white" },
  left: { label: "New, want it → card", cls: "bg-accent text-white" },
  down: { label: "Don't care", cls: "bg-ink text-white" },
};

function TriageCard({ entry, onSwipe }: { entry: LexiconEntry; onSwipe: (d: Swipe) => void }) {
  const [hint, setHint] = useState<SwipeDir | null>(null);
  const { ref, fling } = useSwipe<HTMLDivElement>({ onSwipe, onHint: setHint });
  const topics = topicsFor(entry.en ?? "", entry.categories ?? []);
  const personal = (entry.categories ?? []).find((c) => !/^HSK\b/i.test(c));
  useEffect(() => { void speak(entry.zh); }, [entry.zh]);
  return (
    <div className="space-y-3">
      <div className="relative">
        <div ref={ref} className="touch-none select-none" style={{ willChange: "transform" }}>
          <div className="flex min-h-[44vh] flex-col items-center justify-center gap-2 rounded-3xl border-2 border-line bg-paper p-6 text-center shadow-lg">
            <span lang="zh-CN" className="zh text-6xl font-semibold text-ink">{entry.zh}</span>
            {entry.pinyin && <span className="text-xl text-ink">{entry.pinyin}</span>}
            {entry.en && <span className="text-lg text-ink">{entry.en}</span>}
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {entry.hsk ? <Chip tone="blue">HSK {entry.hsk === 7 ? "7-9" : entry.hsk}</Chip> : null}
              {personal && <Chip tone="gold">{personal}</Chip>}
              {topics.map((t) => <Chip key={t} tone="green">{t}</Chip>)}
              {entry.plecoHistory && entry.plecoHistory.reviewed > 0 && <Chip tone="neutral">Pleco: {entry.plecoHistory.correct}✓ {entry.plecoHistory.incorrect}✗</Chip>}
            </div>
          </div>
        </div>
        {hint && <div className={clsx("pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full px-4 py-1 text-base font-extrabold", HINT[hint].cls)}>{HINT[hint].label}</div>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => fling("left", () => onSwipe("left"))}>← New, want it</Button>
        <Button variant="good" onClick={() => fling("right", () => onSwipe("right"))}>Know it cold →</Button>
        <Button variant="secondary" onClick={() => fling("up", () => onSwipe("up"))}>↑ Fuzzy</Button>
        <Button variant="secondary" onClick={() => fling("down", () => onSwipe("down"))}>↓ Don&apos;t care</Button>
      </div>
    </div>
  );
}

export function TriageStep({ entry, pos, total, kept, onSwipe, onStop }: { entry: LexiconEntry | undefined; pos: number; total: number; kept: number; onSwipe: (d: Swipe) => void; onStop: () => void }) {
  const last = useRef(0);
  // Rounds of 300 (~10 minutes at 2 s a word), so a big pile still feels finishable.
  const roundStart = Math.floor(pos / ROUND) * ROUND;
  const roundSize = Math.min(ROUND, total - roundStart);
  const swipe = (d: Swipe) => {
    // Guard against double-fires from a button tap racing a gesture.
    if (Date.now() - last.current < 120) return;
    last.current = Date.now();
    haptic(SWIPE_MEANING[d].card ? "good" : "tap");
    playSwipe();
    onSwipe(d);
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <ProgressBar value={pos - roundStart} max={Math.max(1, roundSize)} label="Triage progress, this round" className="flex-1" />
        <span className="text-sm font-semibold text-ink-soft">{pos - roundStart}/{roundSize}</span>
      </div>
      <p className="text-sm text-ink-soft">{kept} kept for cards · {(total - pos).toLocaleString()} left in the pile · swipe or use the buttons</p>
      {entry ? <TriageCard key={entry.zh} entry={entry} onSwipe={swipe} /> : <p className="text-base">Loading…</p>}
      <Button variant="ghost" className="w-full" onClick={onStop}>Stop for now (your place is saved)</Button>
    </div>
  );
}
