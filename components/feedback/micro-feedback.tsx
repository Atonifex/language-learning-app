"use client";
/**
 * <MicroFeedback>: the instant right/wrong banner after a tap or typed answer (spec
 * 6.6 layer 1). Shows the verdict, the correct answer with audio, and a one-line why,
 * with a sound and a haptic the moment it appears. Never a bare score.
 *
 * Use it either with explicit props, or pass a JudgeResult as `result` and it fills in
 * correctness and the why from the engine's first item (or its praise).
 */
import { useEffect } from "react";
import { clsx } from "clsx";
import type { JudgeResult } from "@/lib/feedback/client";
import { Button, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { playAnswerSound } from "@/lib/feedback/sfx";
import { AudioButton } from "./audio-button";

export type MicroFeedbackProps = {
  /** The correct / model answer to show (and play). */
  answer: string;
  correct?: boolean;
  /** One line on why (≤ 25 words); defaults to the engine's explanation or praise. */
  why?: string;
  /** What he answered, shown struck through when wrong. */
  yourAnswer?: string;
  result?: JudgeResult;
  lang?: "zh" | "es";
  onNext?: () => void;
  nextLabel?: string;
  /** Mute sound (haptics still fire); e.g. in Rip Through mode. */
  silent?: boolean;
  /** Speak the correct answer automatically when wrong. */
  autoPlay?: boolean;
  className?: string;
};

export function MicroFeedback({ answer, correct: correctProp, why: whyProp, yourAnswer, result, lang = "zh", onNext, nextLabel = "Next", silent, autoPlay, className }: MicroFeedbackProps) {
  const correct = correctProp ?? result?.correct ?? false;
  const firstItem = result?.feedback.items[0];
  const why = whyProp ?? (correct ? result?.feedback.praise ?? firstItem?.explanation_en : firstItem?.explanation_en ?? result?.feedback.praise);
  // A correct answer can still carry a "better way" (amber) note.
  const amber = correct && result?.feedback.verdict === "amber";

  useEffect(() => {
    haptic(correct ? "good" : "bad");
    if (!silent) playAnswerSound(correct ? "good" : "bad");
    if (autoPlay && !correct) {
      void import("@/lib/audio/speak").then(({ speak }) => speak(answer, { lang }));
    }
    // Fire once per shown answer, not on every re-render.
  }, [answer, correct]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      role="status"
      aria-live="assertive"
      className={clsx(
        "animate-pop rounded-3xl border p-4 shadow-sm",
        correct ? (amber ? "border-warn/30 bg-warn-tint" : "border-good/30 bg-good-tint") : "border-bad/30 bg-bad-tint",
        className,
      )}
    >
      <div className={clsx("flex items-center gap-2 text-lg font-bold", correct ? (amber ? "text-warn" : "text-good") : "text-bad")}>
        <span aria-hidden>{correct ? "✓" : "✗"}</span>
        {correct ? (amber ? "Right, and here's a smoother way" : "Right!") : "Not quite"}
      </div>

      {!correct && yourAnswer && (
        <p className="mt-1 text-base text-ink">
          You said <span lang="zh-CN" className="zh line-through decoration-bad decoration-2">{yourAnswer}</span>
        </p>
      )}

      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-paper p-3">
        <div className="min-w-0 flex-1">
          <ZhText text={answer} size="lg" className="text-ink" />
        </div>
        <AudioButton text={answer} lang={lang} label="Play the correct answer" />
      </div>

      {why && <p className="mt-3 text-base text-ink">{why}</p>}

      {onNext && (
        <Button className="mt-4 w-full" variant={correct ? "good" : "primary"} onClick={onNext}>
          {nextLabel}
        </Button>
      )}
    </div>
  );
}
