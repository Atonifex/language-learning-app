"use client";
/**
 * 说书人 speaking in onboarding: a short Chinese line (tap-to-define, pinyin per his
 * setting) with the English right under it, because on day one we don't know his
 * level yet and nothing should block on comprehension. The line is spoken with the
 * Narrator's male storytelling voice; `autoPlay` speaks it when it appears (after a
 * tap, so mobile autoplay rules allow it), and 🔊 replays it.
 */
import { useEffect } from "react";
import { ZhText } from "@/components/zh/zh-text";
import { speak, stopAudio } from "@/lib/audio/speak";
import type { PinyinMode } from "@/lib/schemas";

/** Same voice as the story Narrator (components/story/narrator-card.tsx): calm, mature, male. */
export const NARRATOR_VOICE = "zh-CN-YunyeNeural";
export const NARRATOR_RATE = 0.9;

export type Line = { zh: string; en: string };

export function sayNarrator(zh: string) {
  return speak(zh, { voice: NARRATOR_VOICE, rate: NARRATOR_RATE });
}

export function NarratorSays({ line, autoPlay = false, pinyinMode, sub }: { line: Line; autoPlay?: boolean; pinyinMode?: PinyinMode; sub?: string }) {
  useEffect(() => {
    if (!autoPlay) return;
    void sayNarrator(line.zh);
    return () => stopAudio();
  }, [autoPlay, line.zh]);

  return (
    <figure className="animate-pop rounded-3xl border border-gold/30 bg-gold-tint p-4" data-testid="narrator-says">
      <figcaption className="mb-1 flex items-center justify-between gap-2 text-sm font-bold text-gold">
        <span><span aria-hidden>📜</span> 说书人 · The Narrator</span>
        <button type="button" onClick={() => void sayNarrator(line.zh)} className="grid min-h-11 min-w-11 place-items-center rounded-full text-lg hover:bg-paper" aria-label="Hear the Narrator">🔊</button>
      </figcaption>
      <div className="text-ink"><ZhText text={line.zh} size="lg" pinyinMode={pinyinMode} starSource="placement" /></div>
      <p className="mt-2 text-base text-ink">{line.en}</p>
      {sub && <p className="mt-2 text-base text-ink-soft">{sub}</p>}
    </figure>
  );
}
