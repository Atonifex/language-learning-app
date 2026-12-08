"use client";
/**
 * Pitch Tuner, free practice: type (or pick) any sentence, hear the male model, record,
 * and see your pitch contour over the model's with per-syllable verdicts.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { PracticePanel } from "@/components/accent/practice-panel";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { expectedSyllables } from "@/lib/accent/expected";
import { hasHan } from "@/lib/zh/text";

const PRESETS = ["我觉得挺好的。", "你好，很高兴认识你。", "我们明天一起去吃饭吧。", "不好意思，我听不懂。", "这个东西多少钱？", "我想喝一点儿水。"];
const MAX_CHARS = 24;

export default function TunerPage() {
  const [voice] = useModelVoice();
  const [draft, setDraft] = useState(PRESETS[0]!);
  const [text, setText] = useState(PRESETS[0]!);
  const item = useMemo(() => ({ text, expected: expectedSyllables(text), ref: "accent:tuner" }), [text]);
  const hanCount = [...draft].filter((c) => hasHan(c)).length;
  const valid = hanCount > 0 && hanCount <= MAX_CHARS;

  return (
    <div className="space-y-4">
      <header>
        <Link href="/accent" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Accent Lab</Link>
        <h1 className="text-2xl font-extrabold">Pitch Tuner</h1>
        <p className="text-base text-ink-soft">Any sentence up to {MAX_CHARS} characters. Tones shown are what natives say (3-3 sandhi and half thirds applied).</p>
      </header>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (valid) setText(draft.trim()); }}>
        <label className="sr-only" htmlFor="tuner-text">Sentence</label>
        <input id="tuner-text" lang="zh-CN" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60}
          className="zh min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-paper px-4 text-xl text-ink focus:border-accent" />
        <Button type="submit" disabled={!valid}>Use</Button>
      </form>
      {!valid && <p className="text-base text-bad">{hanCount === 0 ? "Type some Chinese characters." : `Keep it to ${MAX_CHARS} characters for a readable chart.`}</p>}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button key={p} lang="zh-CN" onClick={() => { setDraft(p); setText(p); }}
            className={clsx("zh min-h-11 rounded-full border px-3 text-base", p === text ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}>
            {p}
          </button>
        ))}
      </div>
      {item.expected.length > 0 && <PracticePanel item={item} voice={voice} maxMs={10000} />}
    </div>
  );
}
