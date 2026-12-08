"use client";
/**
 * One multiple-choice comprehension question with instant feedback (spec principle 1:
 * within a second of the tap, say what was right and why). After a choice the right
 * answer turns green, a wrong pick turns red, and the evidence from the text appears.
 */
import { clsx } from "clsx";
import { haptic } from "@/components/ui/primitives";
import type { Choice } from "@/lib/placement/items";

export function Mcq({ id, question, choices, answer, why, chosen, onChoose }: {
  id: string;
  question: string;
  choices: Choice[];
  answer: string;
  why: string;
  chosen?: string;
  onChoose: (choiceId: string, correct: boolean) => void;
}) {
  const done = chosen !== undefined;
  const right = chosen === answer;
  return (
    <fieldset className="space-y-2" data-testid={`mcq-${id}`}>
      <legend className="mb-2 text-lg font-bold text-ink">{question}</legend>
      {choices.map((c) => {
        const isAnswer = c.id === answer;
        const isChosen = c.id === chosen;
        return (
          <button key={c.id} type="button" disabled={done} data-testid={`choice-${id}-${c.id}`}
            onClick={() => { const ok = c.id === answer; haptic(ok ? "good" : "bad"); onChoose(c.id, ok); }}
            className={clsx("flex min-h-12 w-full items-center gap-3 rounded-2xl border px-4 py-2 text-left text-base transition",
              !done && "border-line bg-paper text-ink hover:border-accent",
              done && isAnswer && "border-good/40 bg-good-tint font-semibold text-good",
              done && isChosen && !isAnswer && "animate-shake border-bad/40 bg-bad-tint text-bad",
              done && !isAnswer && !isChosen && "border-line bg-paper text-ink-soft")}>
            <span aria-hidden className="w-5 font-bold">{done && isAnswer ? "✓" : done && isChosen ? "✗" : c.id.toUpperCase()}</span>
            <span>{c.en}</span>
          </button>
        );
      })}
      {done && (
        <div role="status" className={clsx("rounded-2xl px-4 py-3 text-base", right ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} data-testid={`why-${id}`}>
          <p className="font-bold">{right ? "Right." : "Not quite."}</p>
          <p className="text-ink">{why}</p>
        </div>
      )}
    </fieldset>
  );
}
