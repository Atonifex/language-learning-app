"use client";
/**
 * Recognition: see the word, pick its meaning (the default card for Pleco words).
 * Multiple choice instead of "show answer" so every tap gets real right/wrong
 * feedback in under a second, and the distractors' meanings explain the mistake.
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { buildOptions, shortGloss } from "@/lib/srs/answers";
import { AudioButton, ChoiceGrid } from "./parts";
import type { FrontProps } from "./types";

export function RecognitionCard({ item, pool, startedAt, answered, onAnswer }: FrontProps) {
  const p = item.note.payload;
  const options = useMemo(() => buildOptions({ zh: p.zh, en: p.en, pinyin: p.pinyin }, pool, 4, "en"), [p.zh, p.en, p.pinyin, pool]);
  const correctIndex = options.findIndex((o) => o.zh === p.zh);
  const [picked, setPicked] = useState<number>();

  const pick = (i: number) => {
    setPicked(i);
    const o = options[i]!;
    const correct = i === correctIndex;
    onAnswer({
      correct,
      responseMs: Date.now() - startedAt,
      expected: p.zh,
      expectedEn: p.en,
      why: correct ? `${p.zh} means “${shortGloss(p.en)}”.` : `“${shortGloss(o.en)}” is ${o.zh}. ${p.zh} means “${shortGloss(p.en)}”.`,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <span lang="zh-CN" className="zh text-5xl font-semibold text-ink">{p.zh}</span>
        {answered && p.pinyin && <span className="text-lg text-ink-soft">{p.pinyin}</span>}
        <AudioButton text={p.zh} />
      </div>
      <ChoiceGrid options={options} by="en" state={{ picked, correctIndex }} onPick={pick} />
      {!answered && (
        <Button variant="ghost" className="w-full" onClick={() => { setPicked(-1); onAnswer({ correct: false, responseMs: Date.now() - startedAt, expected: p.zh, expectedEn: p.en, why: `${p.zh} (${p.pinyin ?? ""}) means “${shortGloss(p.en)}”. It will come back in a few cards.` }); }}>
          I don&apos;t know
        </Button>
      )}
    </div>
  );
}
