"use client";
/**
 * Comprehension questions with instant feedback (spec 6.6 layer 1): one tap shows
 * right or wrong, the correct option, and the why, with a haptic. Answers are saved
 * as attempts so the can-do checklist ("I can read a graded news story") can see them.
 */
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import type { GradedVersion, NewsItem } from "@/lib/schemas";
import { haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { answeredQuestions, recordAnswer } from "./news-store";

export function Questions({ item, version }: { item: NewsItem; version: GradedVersion }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [prior, setPrior] = useState<Record<string, { chosen: string; correct: boolean }>>({});

  // Answers reset via the parent's key (story + level); only the stored history loads here.
  useEffect(() => { void answeredQuestions(item.id).then(setPrior); }, [item.id]);

  const score = Object.entries(answers).filter(([i, a]) => version.questions[Number(i)]?.answer === a).length;
  const answered = Object.keys(answers).length;

  return (
    <section aria-label="Comprehension questions" className="space-y-4">
      {version.questions.map((q, qi) => {
        const chosen = answers[qi];
        const done = chosen !== undefined;
        const right = done && chosen === q.answer;
        return (
          <div key={qi} className="rounded-3xl border border-line bg-paper p-4">
            <div className="mb-3 font-semibold text-ink">
              <span className="mr-2 text-ink-soft">{qi + 1}.</span>
              <ZhText starSource="news" text={q.q} size="md" />
            </div>
            <div className="grid gap-2">
              {q.options.map((opt, oi) => (
                <button
                  key={oi}
                  type="button"
                  disabled={done}
                  onClick={() => {
                    const ok = oi === q.answer;
                    haptic(ok ? "good" : "bad");
                    setAnswers((s) => ({ ...s, [qi]: oi }));
                    void recordAnswer(item, version.level, qi, opt, ok);
                  }}
                  className={clsx(
                    "zh min-h-12 rounded-2xl border px-4 py-2 text-left text-lg transition",
                    !done && "border-line bg-canvas text-ink hover:border-accent",
                    done && oi === q.answer && "border-good bg-good-tint font-semibold text-good",
                    done && oi === chosen && oi !== q.answer && "border-bad bg-bad-tint text-bad line-through",
                    done && oi !== q.answer && oi !== chosen && "border-line bg-paper text-ink-soft",
                  )}
                >
                  {opt}
                </button>
              ))}
            </div>
            {done && (
              <div role="status" className={clsx("mt-3 rounded-2xl p-3 text-base", right ? "bg-good-tint text-good" : "bg-bad-tint text-bad")}>
                <strong>{right ? "Right. " : `Not quite: it's “${q.options[q.answer]}”. `}</strong>
                <span className="text-ink">{q.why}</span>
              </div>
            )}
            {!done && prior[`q${qi + 1}`] && (
              <p className="mt-2 text-sm text-ink-soft">Last time you {prior[`q${qi + 1}`]!.correct ? "got this right" : "missed this one"}.</p>
            )}
          </div>
        );
      })}
      {answered === version.questions.length && (
        <p role="status" className="rounded-2xl bg-accent-tint p-3 font-semibold text-accent-ink">
          {score}/{version.questions.length} right. {score === version.questions.length ? "You followed the whole story. Now tell the Narrator what you think." : "Re-read the lines the explanations quote, then try the discussion."}
        </p>
      )}
    </section>
  );
}
