"use client";
/**
 * Placement part 3: one short B1 passage with two questions. Every word is
 * tap-to-define through ZhText, so the reading measures understanding, not whether
 * he happens to know one HSK 5 word. Each answer shows the why at once.
 */
import { Button, Card } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { READING } from "@/lib/placement/items";
import type { ReadingAnswer } from "@/lib/placement/learner-model";
import type { PinyinMode } from "@/lib/schemas";
import { Mcq } from "./mcq";

export function Reading({ answers, pinyinMode, onAnswer, onNext }: { answers: ReadingAnswer[]; pinyinMode: PinyinMode; onAnswer: (a: ReadingAnswer) => Promise<void>; onNext: () => void }) {
  const done = READING.questions.every((q) => answers.some((a) => a.id === q.id));
  const highlights = READING.questions.filter((q) => answers.some((a) => a.id === q.id)).map((q) => q.keyPhrase);
  return (
    <div className="space-y-4" data-testid="reading">
      <Card className="space-y-2">
        <h2 lang="zh-CN" className="zh text-xl font-bold">{READING.title}</h2>
        <div className="leading-loose"><ZhText text={READING.zh} highlight={highlights} pinyinMode={pinyinMode} starSource="placement" /></div>
        <p className="text-base text-ink-soft">Tap any word for its meaning.</p>
      </Card>
      {READING.questions.map((q) => (
        <Card key={q.id}>
          <Mcq id={q.id} question={q.question} choices={q.choices} answer={q.answer} why={q.why} chosen={answers.find((a) => a.id === q.id)?.choice}
            onChoose={(choice, correct) => void onAnswer({ id: q.id, choice, correct })} />
        </Card>
      ))}
      {done && (
        <>
          <details className="rounded-2xl border border-line bg-paper p-3 text-base">
            <summary className="min-h-11 cursor-pointer font-semibold text-accent-ink">Show the English</summary>
            <p className="mt-2 text-ink">{READING.en}</p>
          </details>
          <Button className="w-full" onClick={onNext} data-testid="reading-next">Continue to speaking</Button>
        </>
      )}
    </div>
  );
}
