"use client";
/**
 * Placement part 5: three read-aloud sentences, the accent baseline (spec 6.1). Each
 * take runs the Accent Lab's own pipeline (components/accent/practice-panel): Azure
 * pronunciation scoring (or its mock) + our pitch-based tone grader, with the tuner
 * chart and one specific tip. PracticePanel saves every take to the attempts table
 * through lib/accent/log.ts; the ref "accent:baseline:<id>" is the baseline tag, and
 * because it starts with "accent:" the Accent Lab's weekly trend (lib/accent/score)
 * counts it, so his accent curve starts here.
 *
 * No microphone (desktop without one, mock runs, tests): he can skip the recordings;
 * the baseline then starts with his first Accent Lab drill.
 */
import { useMemo, useState, useSyncExternalStore } from "react";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { PracticePanel, type PracticeItem } from "@/components/accent/practice-panel";
import { ZhText } from "@/components/zh/zh-text";
import { expectedSyllables } from "@/lib/accent/expected";
import { targetForSyllable } from "@/lib/accent/log";
import type { AttemptAnalysis, Pron } from "@/lib/accent/analyze";
import { micSupported } from "@/lib/audio/recorder";
import { READ_ALOUD } from "@/lib/placement/items";
import type { AccentResult } from "@/lib/placement/learner-model";

const noop = () => () => undefined;

export const BASELINE_REF = (id: string) => `accent:baseline:${id}`;

/** Analysis of one take → what placement keeps (score, weak targets, tip). */
export function toAccentResult(id: string, zh: string, a: AttemptAnalysis, pron: Pron | null): AccentResult {
  const weak = new Set<string>();
  for (const s of a.tones.syllables) {
    if (s.verdict !== "wrong") continue;
    const t = targetForSyllable(a.expected[s.index]!);
    if (t) weak.add(t);
  }
  return { id, zh, score: a.scores.accent, tone: a.tones.graded > 0 ? a.scores.tone : null, azure: pron && !pron.mock ? pron.accuracy : undefined, weakTargets: [...weak], tip: a.tip };
}

export function ReadAloud({ results, voice, onResult, onNext }: { results: AccentResult[]; voice: string; onResult: (r: AccentResult) => Promise<void>; onNext: () => void }) {
  const hasMic = useSyncExternalStore(noop, micSupported, () => true);
  const [idx, setIdx] = useState(() => Math.min(results.length, READ_ALOUD.length - 1));
  const s = READ_ALOUD[idx]!;
  const item: PracticeItem = useMemo(() => ({ text: s.zh, expected: expectedSyllables(s.zh), ref: BASELINE_REF(s.id) }), [s]);
  const scored = results.find((r) => r.id === s.id);
  const last = idx === READ_ALOUD.length - 1;

  if (!hasMic) {
    return (
      <Card className="space-y-3" data-testid="readaloud-nomic">
        <p className="text-lg font-bold">No microphone here</p>
        <p className="text-base text-ink">I&apos;ll skip the read-aloud for now. Your accent baseline starts the first time you record in the Accent Lab, and the trend line begins there.</p>
        <ul className="space-y-1">{READ_ALOUD.map((r) => <li key={r.id}><ZhText text={r.zh} size="md" /></li>)}</ul>
        <Button className="w-full" onClick={onNext} data-testid="readaloud-skip">Skip recording · see my summary</Button>
      </Card>
    );
  }

  return (
    <div className="space-y-3" data-testid="readaloud">
      <div className="flex items-center justify-between">
        <p className="text-base font-semibold">Sentence {idx + 1} of {READ_ALOUD.length}</p>
        {scored?.score != null && <Chip tone={scored.score >= 80 ? "green" : scored.score >= 60 ? "amber" : "red"}>Accent {scored.score}</Chip>}
      </div>
      <Card className="space-y-1">
        <ZhText text={s.zh} size="xl" />
        <p className="text-base text-ink">{s.en}</p>
        <p className="text-base text-ink-soft">{s.focus}</p>
      </Card>
      <PracticePanel item={item} voice={voice} maxMs={7000} onScored={(a, p) => void onResult(toAccentResult(s.id, s.zh, a, p))}
        cue="Listen once if you like, then record yourself reading it at a natural pace." />
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => (last ? onNext() : setIdx(idx + 1))} data-testid="readaloud-skip-one">
          {scored ? (last ? "See my summary" : "Next sentence") : "Skip this one"}
        </Button>
      </div>
      <p className="text-base text-ink-soft">No mic handy? <button type="button" className="min-h-11 font-semibold text-accent-ink underline" onClick={onNext} data-testid="readaloud-skip">Skip the recordings</button>; the baseline will start in the Accent Lab instead.</p>
    </div>
  );
}
