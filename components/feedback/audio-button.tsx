"use client";
/**
 * Round 44 px play button for any Chinese line in feedback (corrected, native, B2
 * versions, examples). Uses the shared speak() pipeline: cache → Azure → browser voice.
 */
import { useState } from "react";
import { clsx } from "clsx";
import { speak } from "@/lib/audio/speak";
import { haptic } from "@/components/ui/primitives";

export function AudioButton({ text, label, lang = "zh", rate, className }: { text: string; label?: string; lang?: "zh" | "es"; rate?: number; className?: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <button
      type="button"
      aria-label={label ?? `Play: ${text}`}
      onClick={async (e) => {
        e.stopPropagation();
        haptic();
        setPlaying(true);
        await speak(text, { lang, rate });
        setPlaying(false);
      }}
      className={clsx(
        "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-lg text-accent-ink transition hover:border-accent active:scale-95",
        playing && "border-accent bg-accent-tint",
        className,
      )}
    >
      <span aria-hidden>{playing ? "◼" : "▶"}</span>
    </button>
  );
}
