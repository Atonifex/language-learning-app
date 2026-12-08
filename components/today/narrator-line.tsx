"use client";
/**
 * The Narrator's one personal line on the Today screen. It arrives after first paint
 * (cached per day in kv, so usually instantly) and reserves its space while loading so
 * the screen doesn't jump under his thumb.
 */
import { useState } from "react";
import { speak } from "@/lib/audio/speak";
import { ZhText } from "@/components/zh/zh-text";

/** Shown when no line could be fetched or cached (first run, offline). */
const FALLBACK = { zh: "今天也练一点儿吧。", en: "Let's do a little practice today too." };

export function NarratorLine({ line: given, settled = false }: { line: { zh: string; en: string } | null; settled?: boolean }) {
  const [en, setEn] = useState(false);
  const line = given ?? (settled ? FALLBACK : null);
  if (!line) {
    return <div className="h-24 animate-pulse rounded-3xl border border-gold/30 bg-gold-tint" aria-busy="true" aria-label="The Narrator is thinking" />;
  }
  return (
    <figure className="rounded-3xl border border-gold/30 bg-gold-tint p-4" data-testid="today-narrator">
      <figcaption className="mb-1 flex items-center gap-2 text-sm font-bold text-gold"><span aria-hidden>📜</span> 说书人 · The Narrator</figcaption>
      <div className="flex items-start gap-1 text-ink">
        <div className="flex-1"><ZhText text={line.zh} size="md" /></div>
        <button type="button" onClick={() => void speak(line.zh, { voice: "zh-CN-YunyeNeural", rate: 0.9 })} className="grid min-h-11 min-w-11 place-items-center rounded-full text-gold hover:bg-paper" aria-label="Hear the Narrator">🔊</button>
      </div>
      {en ? <p className="mt-1 text-base italic text-ink">{line.en}</p> : <button type="button" className="min-h-11 text-sm font-semibold text-gold" onClick={() => setEn(true)}>English</button>}
    </figure>
  );
}
