"use client";
/**
 * Step 2: "estimate before asking". ~40 words sampled across HSK levels; Ivan answers
 * know it / don't, with audio. From this we infer a known rate per level, so most of
 * the pile is sorted without asking about each word.
 */
import { useEffect, useState } from "react";
import { Button, Card, haptic, ProgressBar } from "@/components/ui/primitives";
import { speak } from "@/lib/audio/speak";
import type { LexiconEntry } from "@/lib/local/db";

export function EstimateStep({ words, initial, onDone, busy }: { words: LexiconEntry[]; initial: Record<string, boolean>; onDone: (answers: Record<string, boolean>) => void; busy: boolean }) {
  const [answers, setAnswers] = useState<Record<string, boolean>>(initial);
  const remaining = words.filter((w) => !(w.zh in answers));
  const current = remaining[0];
  const answered = words.length - remaining.length;

  useEffect(() => { if (current) void speak(current.zh); }, [current]);

  const answer = (known: boolean) => {
    if (!current) return;
    haptic(known ? "good" : "tap");
    setAnswers((a) => ({ ...a, [current.zh]: known }));
  };

  if (!current) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-lg font-bold">That&apos;s the estimate.</p>
        <Button size="lg" className="w-full" disabled={busy} onClick={() => onDone(answers)}>{busy ? "Sorting the pile…" : "Sort the pile"}</Button>
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ProgressBar value={answered} max={words.length} label="Estimate progress" className="flex-1" />
        <span className="text-sm font-semibold text-ink-soft">{answered}/{words.length}</span>
      </div>
      <Card className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <p className="text-base text-ink-soft">Do you know this word?</p>
        <span lang="zh-CN" className="zh text-6xl font-semibold">{current.zh}</span>
        <button type="button" onClick={() => void speak(current.zh)} className="min-h-11 rounded-full px-4 text-base font-semibold text-accent-ink" aria-label="Play again">🔊 Again</button>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Button size="lg" variant="secondary" onClick={() => answer(false)}>Not sure / no</Button>
        <Button size="lg" variant="good" onClick={() => answer(true)}>Know it</Button>
      </div>
      <p className="text-center text-sm text-ink-soft">Be strict: “know it” means you&apos;d understand it in a sentence right away.</p>
      {answered >= 15 && <Button variant="ghost" className="w-full" disabled={busy} onClick={() => onDone(answers)}>Good enough, sort with {answered} answers</Button>}
    </div>
  );
}
