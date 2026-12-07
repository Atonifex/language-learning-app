"use client";
/**
 * The placement summary (spec 6.1): one screen, in the Narrator's voice. His numbers,
 * one real strength, the three things to work on first (each with the evidence that
 * put it there), then the two ways forward: Sort the Pile or the first Daily 15.
 */
import { Card, Chip } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import type { LearnerModel, PinyinMode } from "@/lib/schemas";
import type { NarratorSummary } from "@/lib/placement/summary";
import { sayNarrator } from "../narrator-says";
import { LinkButton } from "../link-button";

const SKILLS: { key: keyof LearnerModel["skillScores"]; label: string }[] = [
  { key: "listening", label: "Listening" },
  { key: "reading", label: "Reading" },
  { key: "speaking", label: "Speaking" },
  { key: "accent", label: "Accent" },
  { key: "complexity", label: "Complexity" },
  { key: "register", label: "Register" },
];

export function SummaryView({ summary, model, skipped, pinyinMode }: { summary: NarratorSummary; model: LearnerModel; skipped: string[]; pinyinMode: PinyinMode }) {
  return (
    <div className="space-y-4" data-testid="placement-summary">
      <figure className="animate-pop space-y-3 rounded-3xl border border-gold/30 bg-gold-tint p-4">
        <figcaption className="flex items-center justify-between text-sm font-bold text-gold">
          <span><span aria-hidden>📜</span> 说书人 · The Narrator</span>
          <button type="button" className="grid min-h-11 min-w-11 place-items-center rounded-full text-lg hover:bg-paper" aria-label="Hear the Narrator" onClick={() => void sayNarrator(summary.lines.map((l) => l.zh).join(""))}>🔊</button>
        </figcaption>
        {summary.lines.map((l, i) => (
          <div key={i}>
            <ZhText text={l.zh} size="md" pinyinMode={pinyinMode} starSource="placement" />
            <p className="text-base text-ink">{l.en}</p>
          </div>
        ))}
      </figure>

      <Card className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">Work on these first</p>
        <ol className="space-y-3" data-testid="focus-list">
          {summary.focus.map((f, i) => (
            <li key={f.id} className="flex gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-base font-bold text-white">{i + 1}</span>
              <div className="min-w-0 space-y-1">
                <p className="text-lg font-bold">{f.title}</p>
                <p className="text-base text-ink">{f.detail}</p>
                {f.said && <p className="text-base text-ink">You: <span lang="zh-CN" className="zh">{f.said}</span></p>}
                {f.better && <p className="text-base text-good">Better: <span lang="zh-CN" className="zh text-ink">{f.better}</span></p>}
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="space-y-2">
        <div className="flex flex-wrap gap-2"><Chip tone="gold">{model.estLevel}</Chip><Chip tone="blue">HSK {model.hskBand >= 7 ? "7-9" : model.hskBand}</Chip><Chip>≈ {model.knownWordCount.toLocaleString("en-US")} words</Chip></div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {SKILLS.map((s) => (
            <div key={s.key}>
              <div className="flex justify-between text-base"><span>{s.label}</span><span className="font-bold">{model.skillScores[s.key]}</span></div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${model.skillScores[s.key]}%` }} /></div>
            </div>
          ))}
        </div>
        {skipped.length > 0 && <p className="text-base text-ink-soft">Skipped: {skipped.join(", ")}. Those scores are starting guesses; they update as you practise.</p>}
      </Card>

      <div className="space-y-2">
        <LinkButton href="/session" className="w-full" testId="summary-daily">Start my first Daily 15</LinkButton>
        <LinkButton href="/onboarding/sort" variant="secondary" className="w-full" testId="summary-sort">Sort the Pile (import Pleco)</LinkButton>
        <LinkButton href="/onboarding" variant="secondary" className="w-full">Back to the overview</LinkButton>
      </div>
    </div>
  );
}
