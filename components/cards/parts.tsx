"use client";
/**
 * Building blocks shared by every card type: audio button, multiple-choice grid,
 * free-answer input (type or speak), the feedback banner, the card back and the
 * rating bar. Keeping them in one place makes every card give feedback the same way:
 * right/wrong, the correct answer with audio, and a one-line why (spec principle 1).
 */
import { clsx } from "clsx";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, Chip } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import type { Rating } from "@/lib/schemas";
import { RATING_LABELS } from "@/lib/srs/suggest";
import type { StoredNote } from "@/lib/srs/factory";
import { shortGloss, type Option } from "@/lib/srs/answers";

export function AudioButton({ text, rate, label = "Play audio", size = "md", autoPlay = false }: { text: string; rate?: number; label?: string; size?: "md" | "lg"; autoPlay?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const play = async () => {
    setPlaying(true);
    await speak(text, { rate });
    setPlaying(false);
  };
  useEffect(() => {
    if (!autoPlay) return;
    // Autoplay on mount (listening cards, Rip Through). Errors are swallowed by speak().
    let alive = true;
    void speak(text, { rate }).finally(() => { if (alive) setPlaying(false); });
    return () => { alive = false; };
  }, [autoPlay, text, rate]);
  return (
    <button
      type="button"
      onClick={() => void play()}
      aria-label={label}
      className={clsx("grid shrink-0 place-items-center rounded-full border border-accent/30 bg-accent-tint text-accent-ink transition active:scale-95", size === "lg" ? "h-20 w-20 text-4xl" : "h-12 w-12 text-2xl", playing && "animate-glow")}
    >
      <span aria-hidden>🔊</span>
    </button>
  );
}

export type ChoiceState = { picked?: number; correctIndex: number };

/** Multiple choice. After a pick, the correct option turns green and a wrong pick red. */
export function ChoiceGrid({ options, by, state, onPick }: { options: Option[]; by: "en" | "zh"; state: ChoiceState; onPick: (i: number) => void }) {
  const answered = state.picked !== undefined;
  return (
    <div className="grid gap-2">
      {options.map((o, i) => {
        const isCorrect = i === state.correctIndex;
        const isPicked = i === state.picked;
        return (
          <button
            key={`${o.zh}-${i}`}
            type="button"
            disabled={answered}
            onClick={() => onPick(i)}
            className={clsx(
              "min-h-14 rounded-2xl border-2 px-4 py-3 text-left text-base font-semibold transition active:scale-[0.99]",
              !answered && "border-line bg-paper text-ink hover:border-accent",
              answered && isCorrect && "border-good bg-good-tint text-good",
              answered && isPicked && !isCorrect && "animate-shake border-bad bg-bad-tint text-bad",
              // No opacity here: the other options' meanings explain the mistake, so they stay AA-readable.
              answered && !isCorrect && !isPicked && "border-line bg-paper text-ink-soft",
            )}
          >
            {by === "zh" ? <span lang="zh-CN" className="zh text-2xl">{o.zh}</span> : shortGloss(o.en)}
          </button>
        );
      })}
    </div>
  );
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function getRecognizer(): SpeechRecognitionLike | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

/**
 * Free answer: type, or tap the mic to speak (browser SpeechRecognition, zh-CN, where
 * available; Chrome on Android has it). The transcript lands in the box so Ivan can
 * fix a misrecognition before submitting.
 */
export function AnswerInput({ onSubmit, placeholder = "Type or speak your answer", disabled, speech = true }: { onSubmit: (text: string, spoken: boolean) => void; placeholder?: string; disabled?: boolean; speech?: boolean }) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [spoken, setSpoken] = useState(false);
  const rec = useRef<SpeechRecognitionLike | null>(null);
  const [canSpeak, setCanSpeak] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection must run after hydration
  useEffect(() => { setCanSpeak(speech && getRecognizer() !== null); }, [speech]);

  const toggleMic = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = getRecognizer();
    if (!r) return;
    r.lang = "zh-CN";
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const t = e.results[0]?.[0]?.transcript ?? "";
      setText(t);
      setSpoken(true);
    };
    r.onerror = () => setListening(false);
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSubmit(text.trim(), spoken); }}
    >
      <input
        lang="zh-CN"
        value={text}
        disabled={disabled}
        onChange={(e) => { setText(e.target.value); setSpoken(false); }}
        placeholder={placeholder}
        aria-label="Your answer"
        className="zh min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-paper px-4 text-lg outline-none focus:border-accent"
      />
      {canSpeak && (
        <button type="button" onClick={toggleMic} disabled={disabled} aria-label={listening ? "Stop listening" : "Speak your answer"} className={clsx("grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl", listening ? "animate-glow bg-bad text-white" : "border border-line bg-paper")}>
          <span aria-hidden>🎤</span>
        </button>
      )}
      <Button type="submit" disabled={disabled || !text.trim()} className="shrink-0">Check</Button>
    </form>
  );
}

export type Verdict = { correct: boolean; why: string; answer: string; answerEn?: string; natural?: string; given?: string };

/** The feedback banner: right/wrong, the correct answer with audio and a one-line why. */
export function FeedbackBanner({ v }: { v: Verdict }) {
  return (
    <div role="status" className={clsx("animate-pop rounded-2xl border-2 p-4", v.correct ? "border-good/40 bg-good-tint" : "border-bad/40 bg-bad-tint")}>
      <div className={clsx("text-lg font-extrabold", v.correct ? "text-good" : "text-bad")}>{v.correct ? "✓ Right" : "✗ Not quite"}</div>
      <div className="mt-2 flex items-center gap-3">
        <AudioButton text={v.natural ?? v.answer} label="Hear the answer" />
        <div className="min-w-0">
          <div lang="zh-CN" className="zh text-xl font-semibold text-ink">{v.natural ?? v.answer}</div>
          {v.answerEn && <div className="text-base text-ink">{v.answerEn}</div>}
        </div>
      </div>
      {v.given && !v.correct && <div className="mt-2 text-base text-ink">You said: <span className="zh">{v.given}</span></div>}
      <p className="mt-2 text-base text-ink">{v.why}</p>
    </div>
  );
}

function sourceLink(note: StoredNote): { href?: string; label: string } {
  const ref = note.sourceRef ?? "";
  if (ref.startsWith("story:")) return { href: "/story", label: `From the story (${ref.slice(6)})` };
  if (note.source === "pleco") return { label: `From your Pleco deck${ref.startsWith("pleco:") ? ` · ${ref.slice(6)}` : ""}` };
  if (note.source === "curriculum") return { label: "From the Primer curriculum" };
  if (note.source === "upgrade_report") return { label: "From an Upgrade Report" };
  if (note.source === "news") return { href: "/more/news", label: "From the News Desk" };
  return { label: `Source: ${note.source.replace("_", " ")}` };
}

/** Card back: audio (male voice), pinyin, gloss, literal gloss, usage note, examples, source. */
export function CardBack({ note }: { note: StoredNote }) {
  const p = note.payload;
  const src = sourceLink(note);
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-paper p-4">
      <div className="flex items-center gap-3">
        <AudioButton text={p.fastSpeech?.careful ?? p.zh} />
        <div className="min-w-0">
          <ZhText text={p.zh} size="lg" pinyinMode="off" />
          {p.pinyin && <div className="text-base text-ink-soft">{p.pinyin}</div>}
        </div>
      </div>
      <div className="text-lg font-semibold text-ink">{p.en}</div>
      {p.literal && <div className="text-base text-ink-soft">Literally: {p.literal}</div>}
      {p.usageNote && <p className="text-base text-ink">{p.usageNote}</p>}
      {p.registerPair && <p className="text-base text-ink">Textbook: <span className="zh">{p.registerPair.textbook}</span> → casual: <span className="zh font-semibold">{p.registerPair.casual}</span></p>}
      {p.fastSpeech && <p className="text-base text-ink">Careful <span className="zh">{p.fastSpeech.careful}</span> · natural <span className="zh font-semibold">{p.fastSpeech.natural}</span></p>}
      {p.sentences.slice(0, 2).map((s) => (
        <div key={s.zh} className="flex items-start gap-2 rounded-xl bg-canvas p-2">
          <AudioButton text={s.zh} label="Hear the sentence" />
          <div className="min-w-0">
            <ZhText text={s.zh} size="md" highlight={[p.zh]} />
            <div className="text-base text-ink-soft">{s.en}</div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {note.hsk && <Chip tone="blue">HSK {note.hsk === 7 ? "7-9" : note.hsk}</Chip>}
        {src.href ? <Link href={src.href} className="font-semibold text-accent-ink underline">{src.label}</Link> : <span className="text-ink-soft">{src.label}</span>}
      </div>
    </div>
  );
}

/** Again / Hard / Good / Easy with the next interval; the suggested one is pre-selected. */
export function RatingBar({ suggested, intervals, onRate, disabled }: { suggested: Rating; intervals: Record<Rating, string>; onRate: (r: Rating) => void; disabled?: boolean }) {
  const tones: Record<Rating, string> = {
    1: "border-bad/40 bg-bad-tint text-bad",
    2: "border-warn/40 bg-warn-tint text-warn",
    3: "border-good/40 bg-good-tint text-good",
    4: "border-accent/40 bg-accent-tint text-accent-ink",
  };
  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label="Rate your recall">
      {([1, 2, 3, 4] as Rating[]).map((r) => (
        <button
          key={r}
          type="button"
          disabled={disabled}
          onClick={() => onRate(r)}
          aria-pressed={r === suggested}
          className={clsx("flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 font-bold transition active:scale-95", tones[r], r === suggested && "ring-4 ring-accent/40")}
        >
          <span className="text-base">{RATING_LABELS[r]}</span>
          <span className="text-sm font-semibold">{intervals[r]}</span>
        </button>
      ))}
    </div>
  );
}
