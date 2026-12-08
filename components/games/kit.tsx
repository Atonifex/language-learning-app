"use client";
/**
 * Shared building blocks for the mini-games (spec 6.5): the game contract, a
 * countdown, the shell (timer bar, score, streak), the end-of-game result card that
 * lists every miss with its why, and a generic multiple-choice runner that most of
 * the recognition games are built on.
 *
 * Every answer gets micro feedback (spec 6.6 layer 1): right/wrong instantly, the
 * correct answer with audio, a one-line why, a sound and a haptic.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import type { GameId } from "@/lib/schemas";
import { Button, Card, Chip, ProgressBar, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { useUi } from "@/lib/store/ui";
import type { DialSettings } from "@/lib/story/difficulty";
import { blip } from "./sounds";
import { recordGameOutcome } from "./learning-hooks";

export type MissedItem = {
  zh: string; // the item (prompt word, sentence…)
  answer?: string; // the right answer when it differs from zh
  given?: string; // what Ivan answered
  en?: string;
  pinyin?: string;
  why?: string;
  /** True when the miss came from the Feedback Engine, which logs its own errors. */
  fromEngine?: boolean;
};

export type GameResult = {
  game: GameId;
  score: number; // 0..1
  passed: boolean;
  correct: number;
  total: number;
  missed: MissedItem[];
  /** Lines Ivan produced (speaking games) for the chapter's Upgrade Report. */
  turns?: string[];
  summary?: string;
};

export type GameProps = {
  config: Record<string, unknown>;
  lang: "zh" | "es";
  partnerName: string;
  flags?: Record<string, boolean | string | number>;
  dial?: DialSettings;
  onDone: (r: GameResult) => void;
};

export const PASS = 0.6;

// ---- tolerant config readers (bible configs vary; never crash on a missing field) --
export function arr<T = unknown>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
export function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : fallback;
}
export function num(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
export function shuffle<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function useCountdown(seconds: number, running: boolean, onEnd?: () => void): number {
  const [left, setLeft] = useState(seconds);
  const endRef = useRef(onEnd);
  useEffect(() => { endRef.current = onEnd; });
  useEffect(() => {
    if (!running) return;
    const started = Date.now() - (seconds - left) * 1000;
    const id = setInterval(() => {
      const l = Math.max(0, seconds - (Date.now() - started) / 1000);
      setLeft(l);
      if (l <= 0) { clearInterval(id); endRef.current?.(); }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when running toggles
  }, [running, seconds]);
  return left;
}

export function GameShell({ title, emoji, seconds, secondsLeft, streak, score, children, intro }: {
  title: string;
  emoji: string;
  seconds?: number;
  secondsLeft?: number;
  streak?: number;
  score?: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-extrabold"><span aria-hidden className="text-2xl">{emoji}</span>{title}</div>
        <div className="flex items-center gap-1.5">
          {!!streak && streak >= 2 && <Chip tone="gold" className="animate-pop">🔥 {streak}</Chip>}
          {score && <Chip tone="blue">{score}</Chip>}
          {seconds !== undefined && secondsLeft !== undefined && <Chip tone={secondsLeft < 10 ? "red" : "neutral"}>{Math.ceil(secondsLeft)}s</Chip>}
        </div>
      </div>
      {seconds !== undefined && secondsLeft !== undefined && <ProgressBar value={secondsLeft} max={seconds} label="Time left" />}
      {intro}
      {children}
    </Card>
  );
}

/** Feedback for one answer + streak rewards; returns the new streak. */
export function useAnswerFeedback() {
  const reward = useUi((s) => s.reward);
  const [streak, setStreak] = useState(0);
  const answer = (correct: boolean) => {
    haptic(correct ? "good" : "bad");
    if (correct) {
      const s = streak + 1;
      setStreak(s);
      blip(s >= 3 ? "streak" : "good", s);
      if (s === 3 || s === 5 || s === 8) reward({ kind: "combo", label: `${s} in a row! 连胜 ×${s}` });
      return s;
    }
    blip("bad");
    setStreak(0);
    return 0;
  };
  return { streak, answer };
}

export function finish(r: Omit<GameResult, "passed"> & { passed?: boolean }): GameResult {
  const result: GameResult = { ...r, score: Math.max(0, Math.min(1, r.score)), passed: r.passed ?? r.score >= PASS };
  void recordGameOutcome(result);
  return result;
}

export function ResultCard({ result, onContinue, lang = "zh", extra }: { result: GameResult; onContinue: () => void; lang?: "zh" | "es"; extra?: ReactNode }) {
  const reward = useUi((s) => s.reward);
  const pct = Math.round(result.score * 100);
  useEffect(() => {
    blip(result.passed ? "win" : "tap");
    if (result.passed) reward({ kind: "xp", label: "XP", amount: Math.round(10 + result.score * 20) });
    if (result.score >= 0.95) reward({ kind: "confetti", label: "Perfect" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- celebrate once
  }, []);
  return (
    <div className="space-y-3" data-testid="game-result">
      <div className={clsx("rounded-3xl p-4 text-center", result.passed ? "bg-good-tint text-good" : "bg-warn-tint text-warn")}>
        <div className="text-4xl font-extrabold">{pct}%</div>
        <div className="font-semibold">{result.total > 0 ? `${result.correct} / ${result.total} ` : ""}{result.passed ? "Cleared!" : "Not yet: here's what to fix"}</div>
        {result.summary && <p className="mt-1 text-base text-ink">{result.summary}</p>}
      </div>
      {extra}
      {result.missed.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-bold uppercase tracking-wide text-ink-soft">Review {result.missed.length > 1 ? "these" : "this"}</div>
          {result.missed.slice(0, 6).map((m, i) => (
            <div key={i} className="rounded-2xl border border-line bg-paper p-3">
              <div className="flex items-center gap-2">
                {lang === "zh" ? <ZhText text={m.answer ?? m.zh} size="md" /> : <span className="text-lg">{m.answer ?? m.zh}</span>}
                <button type="button" onClick={() => void speak(m.answer ?? m.zh, { lang })} className="min-h-11 min-w-11 rounded-full text-accent-ink hover:bg-accent-tint" aria-label="Play">🔊</button>
              </div>
              {m.pinyin && <div className="text-sm text-accent-ink">{m.pinyin}</div>}
              {m.en && <div className="text-base text-ink-soft">{m.en}</div>}
              {m.why && <div className="mt-1 text-base text-ink">💡 {m.why}</div>}
            </div>
          ))}
        </div>
      )}
      <Button className="w-full" size="lg" onClick={onContinue}>Continue ▸</Button>
    </div>
  );
}

export type McqOption = { label: string; correct: boolean; why?: string; sub?: string };
export type McqQuestion = { prompt: ReactNode; audio?: () => void; options: McqOption[]; explain?: string; missed: MissedItem; zhOptions?: boolean };

/**
 * Generic timed multiple-choice game. Options are shuffled once; after each answer
 * the right option lights up with its why before Ivan moves on (generation before
 * reveal: he commits first, then sees the answer).
 */
export function McqGame({ game, title, emoji, questions, seconds = 60, onDone, lang = "zh", intro }: {
  game: GameId;
  title: string;
  emoji: string;
  questions: McqQuestion[];
  seconds?: number;
  onDone: (r: GameResult) => void;
  lang?: "zh" | "es";
  intro?: ReactNode;
}) {
  const qs = useMemo(() => questions.map((q) => ({ ...q, options: shuffle(q.options) })), [questions]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [missed, setMissed] = useState<MissedItem[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);
  const { streak, answer } = useAnswerFeedback();
  const end = (c = correct, m = missed) => setResult(finish({ game, score: qs.length ? c / qs.length : 0, correct: c, total: qs.length, missed: m }));
  const left = useCountdown(seconds, !result && qs.length > 0, () => end(correct, [...missed, ...qs.slice(i + (picked === null ? 0 : 1)).map((q) => q.missed)]));
  const q = qs[i];

  useEffect(() => { q?.audio?.(); /* play each new question's audio once */ }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  if (result) return <GameShell title={title} emoji={emoji}><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;
  if (!q) return <GameShell title={title} emoji={emoji}><p>No items in this game.</p><Button onClick={() => onDone(finish({ game, score: 1, correct: 0, total: 0, missed: [] }))}>Continue</Button></GameShell>;

  const pick = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    const ok = q.options[k]!.correct;
    answer(ok);
    if (ok) setCorrect((c) => c + 1);
    else setMissed((m) => [...m, q.missed]);
  };
  const next = () => {
    if (i + 1 >= qs.length) { end(); return; }
    setI(i + 1);
    setPicked(null);
  };
  const chosen = picked !== null ? q.options[picked] : undefined;
  const right = q.options.find((o) => o.correct);

  return (
    <GameShell title={title} emoji={emoji} seconds={seconds} secondsLeft={left} streak={streak} score={`${i + 1}/${qs.length}`} intro={i === 0 ? intro : undefined}>
      <div className="flex items-start gap-2">
        <div className="flex-1 text-lg">{q.prompt}</div>
        {q.audio && <Button size="sm" variant="secondary" onClick={q.audio} aria-label="Play again">🔊</Button>}
      </div>
      <div className="grid gap-2">
        {q.options.map((o, k) => {
          const state = picked === null ? "idle" : o.correct ? "right" : k === picked ? "wrong" : "dim";
          return (
            <button key={k} type="button" onClick={() => pick(k)} disabled={picked !== null}
              className={clsx("min-h-12 rounded-2xl border px-4 py-2 text-left text-lg transition",
                state === "idle" && "border-line bg-paper hover:border-accent active:scale-[0.99]",
                state === "right" && "animate-pop border-good bg-good-tint text-good",
                state === "wrong" && "animate-shake border-bad bg-bad-tint text-bad",
                state === "dim" && "border-line bg-paper text-ink-soft")}>
              <span className={q.zhOptions ? "zh" : undefined}>{o.label}</span>
              {o.sub && picked !== null && <span className="block text-sm text-ink-soft">{o.sub}</span>}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className={clsx("rounded-2xl p-3 text-base", chosen?.correct ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} role="status">
          <div className="font-bold">{chosen?.correct ? "Right!" : `Not quite: ${right?.label ?? ""}`}</div>
          <div className="text-ink">{chosen?.why ?? right?.why ?? q.explain}</div>
          {!chosen?.correct && right?.why && chosen?.why && <div className="mt-1 text-ink">✓ {right.why}</div>}
        </div>
      )}
      {picked !== null && <Button className="w-full" onClick={next}>{i + 1 >= qs.length ? "See results" : "Next ▸"}</Button>}
    </GameShell>
  );
}
