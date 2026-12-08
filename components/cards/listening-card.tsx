"use client";
/**
 * Listening: audio only. Pick the meaning, or switch to "type what you hear"
 * (transcription, pinyin accepted). Ivan's strength is listening, so this card keeps
 * it sharp on his own vocabulary and on natural speed.
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { buildOptions, shortGloss } from "@/lib/srs/answers";
import { localFallback } from "@/lib/srs/judge";
import { AnswerInput, AudioButton, ChoiceGrid } from "./parts";
import type { FrontProps } from "./types";

export function ListeningCard({ item, pool, startedAt, answered, onAnswer }: FrontProps) {
  const p = item.note.payload;
  // Fast-speech notes are heard in their natural (reduced) form.
  const audio = p.fastSpeech?.natural ?? p.zh;
  const options = useMemo(() => buildOptions({ zh: p.zh, en: p.en }, pool, 4, "en"), [p.zh, p.en, pool]);
  const correctIndex = options.findIndex((o) => o.zh === p.zh);
  const [picked, setPicked] = useState<number>();
  const [typing, setTyping] = useState(false);

  const pick = (i: number) => {
    setPicked(i);
    const correct = i === correctIndex;
    onAnswer({
      correct, responseMs: Date.now() - startedAt, expected: p.zh, expectedEn: p.en,
      why: correct ? `You heard ${p.zh} (${p.pinyin ?? ""}).` : `You heard ${p.zh} (${p.pinyin ?? ""}), “${shortGloss(p.en)}”, not “${shortGloss(options[i]!.en)}”.`,
    });
  };

  const typed = (text: string) => {
    const j = localFallback(text, [p.zh, ...(p.fastSpeech ? [p.fastSpeech.natural] : [])]);
    onAnswer({ correct: j.correct, score: j.score, responseMs: Date.now() - startedAt, expected: p.zh, expectedEn: p.en, given: text, why: j.correct ? j.why : `It was ${p.zh} (${p.pinyin ?? ""}). Listen once more and say it with the audio.` });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-2 py-6">
        <AudioButton text={audio} size="lg" autoPlay label="Play again" />
        <span className="text-base text-ink-soft">{answered ? <span lang="zh-CN" className="zh text-3xl text-ink">{p.zh}</span> : "What did you hear?"}</span>
      </div>
      {typing ? (
        <AnswerInput onSubmit={typed} disabled={answered} placeholder="Type what you hear (汉字 or pinyin)" speech={false} />
      ) : (
        <ChoiceGrid options={options} by="en" state={{ picked, correctIndex }} onPick={pick} />
      )}
      {!answered && (
        <Button variant="ghost" className="w-full" onClick={() => setTyping((t) => !t)}>
          {typing ? "Pick the meaning instead" : "Type what you hear instead"}
        </Button>
      )}
    </div>
  );
}
