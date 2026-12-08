"use client";
/**
 * Shared runner for the timed speaking games (Debate Corner, Retell): a prompt, a
 * clock, any number of spoken or typed lines, then a score from the game's own
 * rubric plus the Feedback Engine's verdict on the whole speech.
 */
import { useState, type ReactNode } from "react";
import { Button, Chip } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { TurnChips } from "@/components/story/turn-chips";
import { SpeakInput } from "@/components/story/speak-input";
import { safeTurn } from "@/lib/story/feedback";
import type { GameId, TurnFeedback } from "@/lib/schemas";
import { GameShell, ResultCard, finish, useCountdown, type GameResult, type MissedItem } from "./kit";

export type Rubric = { score: number; summary: string; missed: MissedItem[]; live?: string[] };

export function TimedTalk({ game, title, emoji, seconds, prompt, helper, situation, rubric, onDone, lang }: {
  game: GameId;
  title: string;
  emoji: string;
  seconds: number;
  prompt: string;
  helper?: ReactNode;
  situation: string;
  rubric: (text: string) => Rubric;
  onDone: (r: GameResult) => void;
  lang: "zh" | "es";
}) {
  const [lines, setLines] = useState<string[]>([]);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fb, setFb] = useState<TurnFeedback | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const text = lines.join("");
  const live = rubric(text).live ?? [];

  const end = async () => {
    if (busy || result) return;
    setBusy(true);
    const f = text ? await safeTurn({ context: "game", text: text.slice(0, 500), situation, lang }) : null;
    setFb(f);
    const r = rubric(text);
    const delivery = !f ? 0 : f.verdict === "green" ? 1 : f.verdict === "amber" ? 0.7 : 0.3;
    setResult(finish({ game, score: r.score * 0.8 + delivery * 0.2, correct: Math.round(r.score * 10), total: 10, missed: r.missed, turns: lines, summary: r.summary }));
    setBusy(false);
  };
  const left = useCountdown(seconds, started && !result, () => void end());

  if (result) return <GameShell title={title} emoji={emoji}><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} extra={fb ? <TurnChips feedback={fb} lang={lang} /> : null} /></GameShell>;
  return (
    <GameShell title={title} emoji={emoji} seconds={started ? seconds : undefined} secondsLeft={started ? left : undefined}>
      <ZhText text={prompt} size="md" />
      {helper}
      {live.length > 0 && <div className="flex flex-wrap gap-1.5">{live.map((l) => <Chip key={l} tone="green"><span className="zh">✓ {l}</span></Chip>)}</div>}
      {!started ? (
        <Button className="w-full" size="lg" onClick={() => setStarted(true)}>Start the clock ({seconds}s)</Button>
      ) : (
        <>
          {lines.length > 0 && <div className="space-y-1 rounded-2xl border border-line p-3">{lines.map((l, i) => <ZhText key={i} text={l} size="md" />)}</div>}
          <SpeakInput lang={lang} disabled={busy} onSubmit={(t) => setLines((ls) => [...ls, t])} submitLabel="Add" />
          <Button className="w-full" disabled={!lines.length || busy} onClick={() => void end()}>{busy ? "Scoring…" : "Done"}</Button>
        </>
      )}
    </GameShell>
  );
}
