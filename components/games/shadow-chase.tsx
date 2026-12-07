"use client";
/**
 * Shadow Chase: shadow a 5 to 10 second line with the pitch overlay and a score.
 * Reuses the Accent Lab practice panel (recording, pitch tuner, Azure scoring) in
 * overlay mode, so scores here mean the same as in the lab.
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { PracticePanel } from "@/components/accent/practice-panel";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { expectedSyllables } from "@/lib/accent/expected";
import { GameShell, ResultCard, arr, finish, str, type GameProps, type GameResult } from "./kit";

export default function ShadowChase({ config, onDone, lang }: GameProps) {
  const [voice] = useModelVoice();
  const line = str(config.line, "我之所以学中文，是因为想跟她的家人聊天。");
  const speeds = arr<number>(config.speeds).filter((n) => typeof n === "number");
  const focus = arr<string>(config.focus).filter((f) => typeof f === "string");
  const item = useMemo(() => ({ text: line, expected: expectedSyllables(line), ref: `game:shadow_chase:${line.slice(0, 12)}` }), [line]);
  const [takes, setTakes] = useState<number[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);

  const end = () => {
    const best = takes.length ? Math.max(...takes) : 0;
    setResult(finish({ game: "shadow_chase", score: best / 100, correct: best >= 60 ? 1 : 0, total: 1, missed: best >= 60 ? [] : [{ zh: line, en: str(config.en) || undefined, why: focus[0] ?? "Shadow it again at the slower speed, matching the pitch curve." }], summary: takes.length ? `Best take: ${Math.round(best)} / 100 over ${takes.length} take${takes.length > 1 ? "s" : ""}.` : "No take recorded." }));
  };

  if (result) return <GameShell title="Shadow Chase" emoji="🗣️"><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;
  return (
    <GameShell title="Shadow Chase" emoji="🗣️" score={takes.length ? `best ${Math.round(Math.max(...takes))}` : undefined}>
      <ZhText text={line} size="lg" />
      {str(config.en) && <p className="text-base text-ink-soft">{str(config.en)}</p>}
      {focus.length > 0 && <ul className="rounded-2xl bg-accent-tint p-3 text-base text-ink">{focus.map((f) => <li key={f}>🎯 {f}</li>)}</ul>}
      <PracticePanel item={item} voice={voice} mode="overlay" rates={speeds.length ? speeds : [0.8, 0.9, 1]} maxMs={12000} showTargetFirst={false}
        onScored={(a) => setTakes((t) => [...t, a.scores.accent ?? a.scores.tone])} />
      <Button className="w-full" variant={takes.length ? "primary" : "ghost"} onClick={end}>{takes.length ? "Finish" : "Skip (can't record now)"}</Button>
    </GameShell>
  );
}
