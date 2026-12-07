"use client";
/**
 * Model voice setting (spec 6.7): a male voice by default, chosen from the Azure male
 * voices. Female voices are available but behind a note, because copying a female
 * speaker's intonation closely can make his Mandarin sound feminine (spec 6.8).
 */
import { useState } from "react";
import { clsx } from "clsx";
import { speak } from "@/lib/audio/speak";
import { MODEL_VOICES } from "@/lib/accent/voices";

const SAMPLE = "我觉得这个办法挺靠谱的。";

export function VoicePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [showFemale, setShowFemale] = useState(MODEL_VOICES.female.some((v) => v.id === value));
  const row = (v: { id: string; label: string; note: string }) => (
    <li key={v.id} className="flex items-center gap-2">
      <button
        role="radio"
        aria-checked={value === v.id}
        onClick={() => onChange(v.id)}
        className={clsx("flex min-h-12 flex-1 items-center gap-3 rounded-2xl border px-4 text-left", value === v.id ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}
      >
        <span aria-hidden className={clsx("h-4 w-4 rounded-full border-2", value === v.id ? "border-accent bg-accent" : "border-line")} />
        <span className="font-semibold">{v.label}</span>
        <span className="text-sm text-ink-soft">{v.note}</span>
      </button>
      <button onClick={() => void speak(SAMPLE, { voice: v.id })} aria-label={`Preview ${v.label}`} className="min-h-12 min-w-12 rounded-2xl border border-line bg-paper text-lg">▶</button>
    </li>
  );
  return (
    <div className="space-y-3">
      <ul role="radiogroup" aria-label="Model voice" className="space-y-2">{MODEL_VOICES.male.map(row)}</ul>
      <button className="min-h-11 text-base font-semibold text-accent-ink underline" onClick={() => setShowFemale((s) => !s)}>
        {showFemale ? "Hide female voices" : "Show female voices"}
      </button>
      {showFemale && (
        <>
          <p className="rounded-2xl bg-warn-tint px-4 py-3 text-base text-warn">
            Heads-up: copying a female speaker&apos;s intonation closely can make your Mandarin sound feminine. Use a male model for shadowing and tone work.
          </p>
          <ul role="radiogroup" aria-label="Female model voices" className="space-y-2">{MODEL_VOICES.female.map(row)}</ul>
        </>
      )}
    </div>
  );
}
