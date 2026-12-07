"use client";
/**
 * Minimal-pair listening rounds: hear one word of a pair, pick which one it was.
 * Reliable perception comes before reliable production (if he can't hear 心 vs 星,
 * he can't monitor his own -n/-ng). Every answer gets immediate feedback with the why,
 * a replay of both, a haptic, and goes to the error log.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, ProgressBar, haptic } from "@/components/ui/primitives";
import { playModel } from "@/lib/accent/audio";
import { saveListeningResult } from "@/lib/accent/log";

export type PairSide = { zh: string; pinyin: string; en: string; ssmlRef?: string; fallbackText?: string };
export type PairRound = { a: PairSide; b: PairSide; why?: string };

export function Discrimination({ rounds, voice, target, onDone }: { rounds: PairRound[]; voice: string; target: string; onDone?: (correct: number, total: number) => void }) {
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState<"a" | "b" | null>(null);
  const [score, setScore] = useState(0);
  const [browserOnly, setBrowserOnly] = useState(false);
  // Which side plays in each round is decided once per mount, so re-renders don't reshuffle.
  const [sides] = useState(() => rounds.map(() => (Math.random() < 0.5 ? "a" : "b") as "a" | "b"));
  const round = rounds[idx];
  const played = useRef(-1);
  // Display order is fixed per round (a left, b right) so position gives no clue.
  const heard = round ? round[sides[idx]!] : null;

  const play = async (side: PairSide, rate = 1) => {
    const how = await playModel(side.zh, { voice, rate, ssmlRef: side.ssmlRef, fallbackText: side.fallbackText });
    if (how === "browser" && side.ssmlRef) setBrowserOnly(true);
  };

  useEffect(() => {
    if (heard && played.current !== idx) { played.current = idx; void play(heard); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- play once per round
  }, [idx]);

  const done = idx >= rounds.length;
  useEffect(() => { if (done) onDone?.(score, rounds.length); }, [done, score, rounds.length, onDone]);

  const pick = (s: "a" | "b") => {
    if (answer || !round) return;
    const ok = s === sides[idx];
    setAnswer(s);
    if (ok) setScore((v) => v + 1);
    haptic(ok ? "good" : "bad");
    void saveListeningResult(target, ok, `${round.a.zh} vs ${round.b.zh}`);
  };

  const summary = useMemo(() => (score / Math.max(1, rounds.length) >= 0.8 ? "Your ear has this contrast. Now make your mouth match it." : "This contrast is still blurry. Replay pairs slowly: listen for the end of the syllable."), [score, rounds.length]);

  if (done) {
    return (
      <Card className="space-y-3 text-center" data-testid="discrimination-done">
        <p className="text-4xl font-extrabold">{score}/{rounds.length}</p>
        <p className="text-lg">{summary}</p>
        <Button onClick={() => { setIdx(0); setScore(0); setAnswer(null); played.current = -1; }}>Again</Button>
      </Card>
    );
  }
  if (!round || !heard) return null;
  const correctSide = sides[idx]!;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ProgressBar value={idx} max={rounds.length} label="Listening progress" />
        <span className="shrink-0 text-sm font-semibold text-ink-soft">{idx + 1}/{rounds.length}</span>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => void play(heard)}>▶ Play again</Button>
        <Button variant="secondary" onClick={() => void play(heard, 0.7)}>🐢 Slow</Button>
      </div>
      {browserOnly && <p className="rounded-2xl bg-warn-tint px-4 py-3 text-base text-warn">Mock mode: the browser voice can&apos;t switch tones, so both may sound alike. With Azure keys you&apos;ll hear the real contrast.</p>}
      <p className="text-lg font-semibold">Which did you hear?</p>
      <div className="grid grid-cols-2 gap-3">
        {(["a", "b"] as const).map((s) => {
          const side = round[s];
          const state = !answer ? "idle" : s === correctSide ? "right" : s === answer ? "wrong" : "idle";
          return (
            <button key={s} onClick={() => pick(s)} disabled={!!answer} data-testid={`pair-${s}`}
              className={clsx("min-h-24 rounded-3xl border-2 p-3 text-center transition", state === "right" ? "border-good bg-good-tint" : state === "wrong" ? "animate-shake border-bad bg-bad-tint" : "border-line bg-paper hover:border-accent")}>
              <span lang="zh-CN" className="zh block text-3xl font-bold text-ink">{side.zh}</span>
              <span className="block text-base text-ink-soft">{side.pinyin}</span>
            </button>
          );
        })}
      </div>
      {answer && (
        <Card className={clsx("space-y-2", answer === correctSide ? "bg-good-tint" : "bg-bad-tint")}>
          <Chip tone={answer === correctSide ? "green" : "red"}>{answer === correctSide ? "Right" : "Not quite"}</Chip>
          <p className="text-base text-ink">
            You heard <span lang="zh-CN" className="zh font-bold">{heard.zh}</span> {heard.pinyin} ({heard.en}). The other one is{" "}
            <span lang="zh-CN" className="zh font-bold">{round[correctSide === "a" ? "b" : "a"].zh}</span> {round[correctSide === "a" ? "b" : "a"].pinyin} ({round[correctSide === "a" ? "b" : "a"].en}).
          </p>
          {round.why && <p className="text-base text-ink">{round.why}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void play(round.a)}>▶ {round.a.zh}</Button>
            <Button variant="secondary" size="sm" onClick={() => void play(round.b)}>▶ {round.b.zh}</Button>
            <Button size="sm" className="ml-auto" onClick={() => { setAnswer(null); setIdx((i) => i + 1); }} data-testid="next">Next →</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
