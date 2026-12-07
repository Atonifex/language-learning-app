"use client";
/**
 * The 1-tap mood and energy check that opens a Daily 15 (spec: Primer table, "adapts to
 * progress and mood"). Minutes default to his daily setting; tapping a mood starts the
 * session straight away, so the check costs one tap, not a form.
 */
import { clsx } from "clsx";
import { useState } from "react";
import type { Mood } from "@/lib/schemas";
import { MINUTE_OPTIONS, type SessionMinutes } from "@/lib/session/types";
import { haptic } from "@/components/ui/primitives";

const MOODS: { mood: Mood; emoji: string; label: string; hint: string }[] = [
  { mood: "low", emoji: "😮‍💨", label: "Low energy", hint: "Shorter and gentler, more review, no live scene" },
  { mood: "ok", emoji: "🙂", label: "OK", hint: "The usual mix" },
  { mood: "great", emoji: "🔥", label: "Bring it", hint: "Live scene if one's next, plus a stretch challenge" },
];

export function MoodCheck({ defaultMinutes, onStart, busy }: { defaultMinutes: SessionMinutes; onStart: (mood: Mood, minutes: SessionMinutes) => void; busy?: boolean }) {
  const [minutes, setMinutes] = useState<SessionMinutes>(defaultMinutes);
  return (
    <section className="space-y-5" data-testid="mood-check" aria-busy={busy}>
      <div>
        <h1 className="text-2xl font-extrabold">How&apos;s your energy?</h1>
        <p className="text-base text-ink-soft">One tap and we start. The session adapts to it.</p>
      </div>
      <div className="grid gap-3">
        {MOODS.map((m) => (
          <button key={m.mood} type="button" disabled={busy} data-testid={`mood-${m.mood}`}
            onClick={() => { haptic(); onStart(m.mood, minutes); }}
            className="flex min-h-20 items-center gap-4 rounded-3xl border-2 border-line bg-paper px-5 text-left transition hover:border-accent active:scale-[0.99] disabled:opacity-50">
            <span className="text-4xl" aria-hidden>{m.emoji}</span>
            <span>
              <span className="block text-lg font-bold text-ink">{m.label}</span>
              <span className="block text-base text-ink-soft">{m.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <div>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-soft">Minutes</h2>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Minutes">
          {MINUTE_OPTIONS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={minutes === m} onClick={() => setMinutes(m)} data-testid={`minutes-${m}`}
              className={clsx("min-h-12 rounded-2xl border-2 text-lg font-bold", minutes === m ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {busy && <p className="text-base text-ink" role="status">Building today&apos;s session…</p>}
    </section>
  );
}
