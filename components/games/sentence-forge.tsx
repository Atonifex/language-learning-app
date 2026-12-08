"use client";
/**
 * Sentence Forge: tap chunks into order to build the sentence, then say it aloud.
 * Building first, then speaking, turns recognition into production (the point of the
 * game). A wrong order shows where it first went off and why that order matters.
 */
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { SpeakInput } from "@/components/story/speak-input";
import { speak } from "@/lib/audio/speak";
import { normalizeZh } from "@/lib/zh/text";
import { similarity } from "@/lib/story/feedback";
import { GameShell, ResultCard, arr, finish, str, shuffle, useAnswerFeedback, useCountdown, type GameProps, type GameResult } from "./kit";

const DEFAULT = { chunks: ["既然来了，", "就", "多吃", "一点儿", "吧。"], answer: "既然来了，就多吃一点儿吧。", en: "Since you're here, eat a bit more." };

export default function SentenceForge({ config, onDone, dial, lang }: GameProps) {
  const chunks = arr<string>(config.chunks).filter((c) => typeof c === "string");
  const source = chunks.length >= 2 ? { chunks, answer: str(config.answer, chunks.join("")), en: str(config.en) } : DEFAULT;
  const bank = useMemo(() => {
    // Shuffle, but never hand him the answer already in order.
    let s = shuffle(source.chunks.map((c, i) => ({ c, i })));
    for (let k = 0; k < 4 && s.every((x, j) => x.i === j); k++) s = shuffle(s);
    return s;
  }, [source.chunks]);
  const [built, setBuilt] = useState<number[]>([]); // indexes into bank
  const [checked, setChecked] = useState<null | boolean>(null);
  const [spoken, setSpoken] = useState<{ text: string; score: number } | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const { answer } = useAnswerFeedback();
  const attempt = built.map((k) => bank[k]!.c).join("");
  const done = (said?: { text: string; score: number }) => {
    const order = checked ? 1 : 0;
    const voice = said ? said.score : 0;
    const missed = checked ? [] : [{ zh: source.answer, given: attempt, en: source.en, why: "Chinese order: time and place come before the verb; the reason before the result." }];
    setResult(finish({ game: "sentence_forge", score: said ? order * 0.6 + voice * 0.4 : order * 0.8, correct: order, total: 1, missed, turns: said ? [said.text] : undefined }));
  };
  const left = useCountdown(90, !result, () => done(spoken ?? undefined));

  if (result) return <GameShell title="Sentence Forge" emoji="🔨"><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;

  const check = () => {
    const ok = normalizeZh(attempt) === normalizeZh(source.answer);
    setChecked(ok);
    answer(ok);
    void speak(source.answer, { rate: dial?.rate ?? 1, lang });
  };
  const firstOff = checked === false ? built.findIndex((k, j) => bank[k]!.i !== j) : -1;

  return (
    <GameShell title="Sentence Forge" emoji="🔨" seconds={90} secondsLeft={left}>
      {source.en && dial?.englishHints !== false && <p className="text-base text-ink-soft">Build: “{source.en}”</p>}
      <div className={clsx("min-h-16 rounded-2xl border-2 border-dashed p-3", checked === true ? "border-good bg-good-tint" : checked === false ? "border-bad bg-bad-tint" : "border-line")} aria-label="Your sentence">
        <div className="flex flex-wrap gap-1.5">
          {built.map((k, j) => (
            <button key={k} type="button" disabled={checked !== null} onClick={() => setBuilt((b) => b.filter((x) => x !== k))}
              className={clsx("zh min-h-11 rounded-xl px-3 text-lg", j === firstOff ? "bg-bad text-white" : "bg-accent text-white")}>{bank[k]!.c}</button>
          ))}
          {!built.length && <span className="text-base text-ink-soft">Tap the pieces in order…</span>}
        </div>
      </div>
      {checked === null && (
        <div className="flex flex-wrap gap-2">
          {bank.map((x, k) => !built.includes(k) && (
            <button key={k} type="button" onClick={() => setBuilt((b) => [...b, k])} className="zh min-h-12 rounded-xl border border-line bg-paper px-3 text-lg active:scale-95">{x.c}</button>
          ))}
        </div>
      )}
      {checked === null && <Button className="w-full" disabled={built.length !== bank.length} onClick={check}>Check order</Button>}
      {checked !== null && (
        <div className="space-y-3">
          <div className={clsx("rounded-2xl p-3", checked ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} role="status">
            <div className="font-bold">{checked ? "Forged!" : "Not this order. The right one:"}</div>
            <ZhText text={source.answer} size="md" className="text-ink" />
            {!checked && <p className="text-base text-ink">The first piece out of place is highlighted. Chinese puts time, place and reason before the action.</p>}
          </div>
          {!spoken ? (
            <>
              <p className="text-base font-semibold">Now say it aloud (or type it):</p>
              <SpeakInput lang={lang} onSubmit={(t) => { const sc = similarity(t, source.answer); setSpoken({ text: t, score: sc }); answer(sc >= 0.7); }} submitLabel="Check" />
              <Button variant="ghost" className="w-full" onClick={() => done()}>Skip speaking</Button>
            </>
          ) : (
            <>
              <p className={clsx("rounded-2xl p-3 text-base", spoken.score >= 0.7 ? "bg-good-tint text-good" : "bg-warn-tint text-warn")}>
                <span className="text-ink">You said 「{spoken.text}」: {Math.round(spoken.score * 100)}% match. {spoken.score >= 0.7 ? "Smooth." : "Listen once more and say it in one breath."}</span>
              </p>
              <Button className="w-full" onClick={() => done(spoken)}>Finish</Button>
            </>
          )}
        </div>
      )}
    </GameShell>
  );
}
