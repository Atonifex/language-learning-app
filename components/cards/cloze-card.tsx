"use client";
/**
 * Cloze: a sentence with a blank. Pick from 4 or type it. Studying words inside
 * sentences (not bare) is the spec's point for Pleco imports: context makes recall
 * transfer to real conversation.
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { buildOptions } from "@/lib/srs/answers";
import { clozeFor } from "@/lib/srs/factory";
import { localFallback } from "@/lib/srs/judge";
import { AnswerInput, ChoiceGrid } from "./parts";
import type { FrontProps } from "./types";

export function ClozeCard({ item, pool, startedAt, answered, onAnswer }: FrontProps) {
  const note = item.note;
  const cz = useMemo(() => clozeFor(note), [note]);
  const answer = cz?.answer ?? note.payload.zh;
  const sentence = cz?.sentence ?? { zh: note.payload.zh, en: note.payload.en };
  const options = useMemo(() => buildOptions({ zh: answer, en: answer }, pool.map((d) => ({ ...d, en: d.zh })), 4, "zh"), [answer, pool]);
  const correctIndex = options.findIndex((o) => o.zh === answer);
  const [picked, setPicked] = useState<number>();
  const [typing, setTyping] = useState(false);
  const [before, after] = useMemo(() => {
    const i = sentence.zh.indexOf(answer);
    return i < 0 ? [sentence.zh, ""] : [sentence.zh.slice(0, i), sentence.zh.slice(i + answer.length)];
  }, [sentence.zh, answer]);

  const report = (correct: boolean, given?: string, score?: number) => onAnswer({
    correct, score, given, responseMs: Date.now() - startedAt, expected: sentence.zh, expectedEn: sentence.en,
    why: correct ? `${answer} fits: ${sentence.en}` : `The blank is ${answer}${note.payload.pinyin && note.kind === "word" ? ` (${note.payload.pinyin})` : ""}: ${sentence.en}`,
  });

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-paper p-4 text-center">
        <p lang="zh-CN" className="zh text-2xl leading-relaxed text-ink">
          {before}
          <span className={answered ? "rounded bg-gold-tint px-1 font-bold text-ink underline decoration-gold" : "inline-block min-w-16 border-b-4 border-accent"}>{answered ? answer : " "}</span>
          {after}
        </p>
        <p className="mt-2 text-base text-ink-soft">{sentence.en}</p>
      </div>
      {typing ? (
        <AnswerInput disabled={answered} onSubmit={(t) => { const j = localFallback(t, [answer]); report(j.correct, t, j.score); }} placeholder="Fill the blank" />
      ) : (
        <ChoiceGrid options={options} by="zh" state={{ picked, correctIndex }} onPick={(i) => { setPicked(i); report(i === correctIndex, options[i]!.zh); }} />
      )}
      {!answered && <Button variant="ghost" className="w-full" onClick={() => setTyping((t) => !t)}>{typing ? "Show choices" : "Type it instead"}</Button>}
    </div>
  );
}
