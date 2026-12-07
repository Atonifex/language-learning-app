"use client";
/**
 * <PronunciationView>: scored attempt (spec 6.6 layer 3). Each character is coloured
 * by accuracy, with the expected pinyin and a tone glyph above it, the overall scores,
 * and the ONE specific tip. `children` is a slot for the Accent Lab's pitch-contour
 * component (his contour against the target), so this view stays chart-agnostic.
 *
 * Note: Azure gives no tone score for zh-CN (docs/API_NOTES.md), so per-character
 * colour is segmental accuracy; tone feedback comes from the pitch contour slot.
 */
import type { ReactNode } from "react";
import { clsx } from "clsx";
import type { PronunciationResult, SyllableScore } from "@/lib/schemas";
import { AudioButton } from "./audio-button";
import { FeedbackItemDetail } from "./feedback-item-detail";

const TONE_GLYPH: Record<number, string> = { 0: "·", 1: "ˉ", 2: "ˊ", 3: "ˇ", 4: "ˋ", 5: "·" };
const TONE_NAME: Record<number, string> = { 0: "neutral tone", 1: "first tone", 2: "second tone", 3: "third tone", 4: "fourth tone", 5: "neutral tone" };

export function accuracyBand(acc: number): "good" | "ok" | "bad" {
  return acc >= 85 ? "good" : acc >= 60 ? "ok" : "bad";
}

const BAND_CLASS = {
  good: "bg-good-tint text-good border-good/30",
  ok: "bg-warn-tint text-warn border-warn/30",
  bad: "bg-bad-tint text-bad border-bad/30",
} as const;

function CharCell({ s }: { s: SyllableScore }) {
  const band = s.errorType === "Omission" ? "bad" : accuracyBand(s.accuracy);
  return (
    <div
      className={clsx("flex min-w-12 flex-col items-center rounded-2xl border px-2 py-1", BAND_CLASS[band])}
      aria-label={`${s.char}, ${s.pinyin}, ${TONE_NAME[s.expectedTone] ?? ""}, accuracy ${Math.round(s.accuracy)}${s.errorType !== "None" ? `, ${s.errorType}` : ""}`}
    >
      <span className="text-sm font-semibold leading-tight" aria-hidden>
        {s.pinyin || TONE_GLYPH[s.expectedTone]}
      </span>
      <span className="text-xs leading-none" aria-hidden>{TONE_GLYPH[s.expectedTone]}</span>
      <span lang="zh-CN" className={clsx("zh text-3xl font-semibold leading-snug", s.errorType === "Omission" && "line-through")} aria-hidden>
        {s.char}
      </span>
      <span className="text-xs font-semibold" aria-hidden>{Math.round(s.accuracy)}</span>
    </div>
  );
}

function Score({ label, value }: { label: string; value?: number }) {
  if (value === undefined) return null;
  return (
    <div className="flex flex-col items-center rounded-2xl bg-canvas px-3 py-2">
      <span className="text-xl font-bold text-ink">{Math.round(value)}</span>
      <span className="text-sm text-ink-soft">{label}</span>
    </div>
  );
}

export function PronunciationView({ result, children, compact, lang = "zh", className }: {
  result: PronunciationResult;
  /** Slot for the pitch-contour chart (provided by the Accent Lab). */
  children?: ReactNode;
  compact?: boolean;
  lang?: "zh" | "es";
  className?: string;
}) {
  return (
    <div className={clsx("space-y-3", className)}>
      <div className="flex items-start gap-2">
        <div className="flex flex-1 flex-wrap gap-1.5" role="list" aria-label="Score per character">
          {result.syllables.map((s, i) => (
            <div role="listitem" key={i}>
              <CharCell s={s} />
            </div>
          ))}
        </div>
        <AudioButton text={result.referenceText} lang={lang} label="Play the model" />
      </div>

      {!compact && (
        <div className="grid grid-cols-3 gap-2">
          <Score label="Accuracy" value={result.accuracy} />
          <Score label="Fluency" value={result.fluency} />
          <Score label="Complete" value={result.completeness} />
        </div>
      )}

      {children}

      <p className="rounded-2xl border border-accent/30 bg-accent-tint p-3 text-base text-accent-ink">
        <span className="font-semibold">Tip: </span>
        {result.tip}
      </p>

      {!compact && result.items.length > 0 && (
        <div className="space-y-4">
          {result.items.map((it, i) => <FeedbackItemDetail key={i} item={it} lang={lang} />)}
        </div>
      )}
    </div>
  );
}
