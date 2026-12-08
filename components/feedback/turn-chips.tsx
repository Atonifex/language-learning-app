"use client";
/**
 * <TurnChips>: chips under one transcript line in a scene (spec 6.6 layer 2).
 * The verdict chip (green natural / amber better way / red fix this) comes first, then
 * one chip per item. Tapping any chip opens a bottom sheet with the full detail
 * (original → corrected → native → B2, why, example, audio). Turn feedback arrives
 * asynchronously, so a `loading` state keeps the line's layout stable meanwhile.
 */
import { useState } from "react";
import { clsx } from "clsx";
import type { FeedbackItem, TurnFeedback } from "@/lib/schemas";
import { Sheet, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { FeedbackItemDetail } from "./feedback-item-detail";
import { CATEGORY_LABEL, TONE_CLASS, VERDICT_LABEL, VERDICT_TONE, itemTone, type Tone } from "./labels";

function ChipButton({ tone, children, onClick, label }: { tone: Tone; children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => { haptic(); onClick(); }}
      className={clsx("inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm font-semibold transition active:scale-95", TONE_CLASS[tone])}
    >
      {children}
    </button>
  );
}

type Open = { kind: "item"; item: FeedbackItem } | { kind: "summary" } | null;

export function TurnChips({ feedback, loading, lang = "zh", className }: { feedback?: TurnFeedback | null; loading?: boolean; lang?: "zh" | "es"; className?: string }) {
  const [open, setOpen] = useState<Open>(null);

  if (loading && !feedback) {
    return (
      <div className={clsx("flex min-h-11 items-center gap-2", className)} aria-busy="true" aria-label="Checking your line">
        <span className="h-7 w-20 animate-pulse rounded-full bg-line" />
        <span className="h-7 w-16 animate-pulse rounded-full bg-line" />
      </div>
    );
  }
  if (!feedback) return null;

  const icon = feedback.verdict === "green" ? "✓" : feedback.verdict === "amber" ? "≈" : "!";
  return (
    <>
      <div className={clsx("flex flex-wrap items-center gap-2", className)}>
        <ChipButton tone={VERDICT_TONE[feedback.verdict]} label={`${VERDICT_LABEL[feedback.verdict]}: show details`} onClick={() => setOpen({ kind: "summary" })}>
          <span aria-hidden>{icon}</span> {VERDICT_LABEL[feedback.verdict]}
        </ChipButton>
        {feedback.items.map((it, i) => (
          <ChipButton key={i} tone={itemTone(it)} label={`${CATEGORY_LABEL[it.category]}: show details`} onClick={() => setOpen({ kind: "item", item: it })}>
            {CATEGORY_LABEL[it.category]}
          </ChipButton>
        ))}
      </div>

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.kind === "item" ? CATEGORY_LABEL[open.item.category] : VERDICT_LABEL[feedback.verdict]}>
        {open?.kind === "item" && <FeedbackItemDetail item={open.item} lang={lang} />}
        {open?.kind === "summary" && (
          <div className="space-y-3">
            {feedback.praise && <p className="rounded-2xl bg-good-tint p-3 text-base text-good">{feedback.praise}</p>}
            {feedback.recast && (
              <div className="rounded-2xl bg-canvas p-3">
                <div className="text-sm font-semibold text-ink-soft">How they echoed it</div>
                <ZhText text={feedback.recast} size="md" className="text-ink" />
              </div>
            )}
            {feedback.items.length === 0 ? (
              <p className="text-base text-ink">Nothing to fix in this line.</p>
            ) : (
              feedback.items.map((it, i) => (
                <button key={i} type="button" onClick={() => setOpen({ kind: "item", item: it })} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl border border-line bg-paper p-3 text-left">
                  <span className="text-base text-ink">{it.explanation_en}</span>
                  <span aria-hidden className="text-accent-ink">›</span>
                </button>
              ))
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
