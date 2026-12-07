"use client";
/**
 * Placement part 1: the yes/no word grid (lib/placement/grid.ts). Ten tiles a round;
 * he taps the words he knows. After each round he sees what happened and why it
 * matters: how many real words he knew, which tiles were made up (and that ticking
 * one costs him a little, because the estimate corrects for it), and the meanings of
 * real words he didn't tick, so even the test teaches something.
 */
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, haptic } from "@/components/ui/primitives";
import { answerRound, currentRound, gridEstimate, MAX_ROUNDS, newGrid, type GridState, type RoundFeedback } from "@/lib/placement/grid";
import type { GridSummary } from "@/lib/placement/learner-model";
import { useHskData } from "./use-hsk";

const levelName = (l: number) => (l >= 7 ? "HSK 7-9" : `HSK ${l}`);

export function toGridSummary(g: GridState): GridSummary {
  const e = gridEstimate(g);
  return { vocab: e.vocab, hskBand: e.hskBand, levelBand: e.levelBand, falseAlarmRate: e.falseAlarmRate, lowConfidence: e.lowConfidence, known: e.known };
}

export function WordGrid({ grid, seed, onSave, onNext }: { grid?: GridState; seed: number; onSave: (g: GridState, summary?: GridSummary) => Promise<void>; onNext: () => void }) {
  const data = useHskData();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [fb, setFb] = useState<RoundFeedback | null>(null);
  const [busy, setBusy] = useState(false);

  // First visit: build round 1 from the seed and save it, so a reload shows the same words.
  useEffect(() => {
    if (data && !grid) void onSave(newGrid(data.pool, data.fakes, seed));
  }, [data, grid, seed, onSave]);

  if (!data || !grid) return <p className="py-10 text-center text-ink-soft">Shuffling words…</p>;
  const round = currentRound(grid);

  const submit = async () => {
    if (!round || busy) return;
    setBusy(true);
    haptic("tap");
    const { state, feedback } = answerRound(grid, [...picked], data.pool, data.fakes);
    await onSave(state, state.done ? toGridSummary(state) : undefined);
    haptic(feedback.fakesCaught.length ? "bad" : "good");
    setFb(feedback);
    setPicked(new Set());
    setBusy(false);
  };

  // Round feedback: shown after every round, including the last.
  if (fb) {
    const g = (zh: string) => data.byWord.get(zh);
    return (
      <Card className="space-y-3" data-testid="grid-feedback">
        <p className="text-lg font-bold">
          {levelName(fb.level)}: you knew {fb.hits} of {fb.realShown} real words.
        </p>
        {fb.fakesCaught.length > 0 ? (
          <p className="rounded-2xl bg-warn-tint px-4 py-3 text-base text-warn">
            <span lang="zh-CN" className="zh font-bold">{fb.fakesCaught.join("、")}</span> {fb.fakesCaught.length === 1 ? "was" : "were"} made up. No harm done: I subtract a little for each, so guessing can&apos;t inflate your level.
          </p>
        ) : (
          <p className="rounded-2xl bg-good-tint px-4 py-3 text-base text-good">
            You skipped the made-up ones (<span lang="zh-CN" className="zh font-bold">{fb.fakesAvoided.join("、")}</span>). Honest ticks make the estimate sharp.
          </p>
        )}
        {fb.missed.length > 0 && (
          <div>
            <p className="text-base font-semibold text-ink">Real words you didn&apos;t tick:</p>
            <ul className="mt-1 space-y-1">
              {fb.missed.slice(0, 3).map((zh) => (
                <li key={zh} className="text-base text-ink"><span lang="zh-CN" className="zh text-lg font-bold">{zh}</span> {g(zh)?.pinyin} · {g(zh)?.en.split(";")[0]}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-base text-ink-soft">
          {fb.move === "up" ? "Strong round: next one is harder." : fb.move === "down" ? "That level is a stretch: next one is a step easier." : "Right at your edge: one more at this level."}
        </p>
        <Button className="w-full" onClick={() => setFb(null)} data-testid="grid-next">{grid.done ? "See my estimate" : "Next round"}</Button>
      </Card>
    );
  }

  if (!round) {
    const e = toGridSummary(grid);
    const nextPct = e.hskBand < 7 ? Math.round((e.known[e.hskBand + 1] ?? 0) * 100) : null;
    return (
      <Card className="space-y-3" data-testid="grid-estimate">
        <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">Vocabulary estimate</p>
        <p className="text-3xl font-extrabold">≈ {e.vocab.toLocaleString("en-US")} words</p>
        <div className="flex flex-wrap gap-2"><Chip tone="blue">{levelName(e.hskBand)} solid</Chip><Chip tone="gold">{e.levelBand}</Chip>{nextPct !== null && <Chip>{nextPct}% of {levelName(e.hskBand + 1)}</Chip>}</div>
        <p className="text-base text-ink">
          Based on {grid.rounds.length} rounds. You ticked {Math.round(e.falseAlarmRate * 100)}% of the made-up words{e.lowConfidence ? ", so I've been conservative" : ""}.
        </p>
        <Button className="w-full" onClick={onNext} data-testid="grid-continue">Continue to listening</Button>
      </Card>
    );
  }

  return (
    <div className="space-y-3" data-testid="word-grid">
      <div className="flex items-center justify-between">
        <p className="text-base font-semibold">Round {grid.rounds.length} of up to {MAX_ROUNDS}</p>
        <Chip tone="blue">{levelName(round.level)}</Chip>
      </div>
      <p className="text-base text-ink">Tap every word you know. A few are made up, so only tick words you&apos;d recognise in the wild.</p>
      <div className="grid grid-cols-2 gap-2">
        {round.items.map((it) => {
          const on = picked.has(it.zh);
          return (
            <button key={it.zh} type="button" aria-pressed={on} data-testid="grid-tile"
              onClick={() => { haptic(); const n = new Set(picked); if (on) n.delete(it.zh); else n.add(it.zh); setPicked(n); }}
              className={clsx("zh min-h-16 rounded-2xl border text-2xl font-semibold transition", on ? "border-accent bg-accent text-white" : "border-line bg-paper text-ink")}
              lang="zh-CN">
              {it.zh}{on && <span className="sr-only"> (known)</span>}
            </button>
          );
        })}
      </div>
      <Button size="lg" className="w-full" onClick={() => void submit()} disabled={busy} data-testid="grid-done">
        {picked.size === 0 ? "I know none of these" : `Done · ${picked.size} known`}
      </Button>
    </div>
  );
}
