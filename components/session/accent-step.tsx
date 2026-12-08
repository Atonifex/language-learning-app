"use client";
/**
 * Step 4, the accent micro-drill: the items lib/accent/pick chose from the error log,
 * run inline with the M5 practice loop (<PracticePanel>: model audio → record → tone
 * grader + Azure → tuner chart → one tip → retry; every take is logged to the error
 * log by M5). This is the micro-drill path of M5's <DrillRunner>, minus its page
 * chrome and links, plus a position saved after every item so a reload resumes on
 * the same item.
 */
import { useMemo } from "react";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { PracticePanel } from "@/components/accent/practice-panel";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { drillCue, expectedForItem, getDrill, isSoundDrill, needsSsml, pairItems } from "@/lib/accent/drills";
import { playModel } from "@/lib/accent/audio";
import type { AttemptAnalysis } from "@/lib/accent/analyze";
import { AccentPayload } from "@/lib/session/types";
import type { StepProps } from "./types";

export type AccentStepState = { pos: number; results: Record<string, number> };

/** A take at or above this accent score counts as clean (M5's micro-drill threshold). */
const CLEAN = 85;

export function AccentStep({ step, state, save, done }: StepProps<AccentStepState>) {
  const payload = AccentPayload.parse(step.payload);
  const drill = getDrill(payload.drillId);
  const [voice] = useModelVoice();
  const order = useMemo(() => (drill ? payload.items.filter((i) => i < drill.items.length) : []), [drill, payload.items]);
  const pos = state.pos ?? 0;
  const results = state.results ?? {};

  if (!drill || order.length === 0) {
    return <Card className="space-y-3"><p className="text-base">This drill isn&apos;t available on this version.</p><Button className="w-full" onClick={() => done({ clean: 0, scored: 0, total: 0 })}>Continue ▸</Button></Card>;
  }

  const index = order[Math.min(pos, order.length - 1)]!;
  const item = drill.items[index]!;
  const ssml = needsSsml(drill);
  const contrast = pairItems(drill).find((p) => p.index === index)?.contrast;
  const practice = { text: item.zh, expected: expectedForItem(drill, item), ref: `accent:${drill.id}:${index}`, drillTarget: drill.target, ssmlRef: ssml ? `drill:${drill.id}:${index}:main` : undefined };
  const clean = (r: Record<string, number>) => Object.values(r).filter((v) => v >= CLEAN).length;

  const onScored = (a: AttemptAnalysis) => save((prev) => ({ results: { ...(prev.results ?? {}), [String(index)]: a.scores.accent ?? a.scores.tone } }));
  const next = () => {
    const p = pos + 1;
    if (p >= order.length) done({ clean: clean(results), scored: Object.keys(results).length, total: order.length, title: drill.title });
    else save({ pos: p });
  };

  return (
    <div className="space-y-3" data-testid="accent-step">
      <p className="text-base text-ink">{payload.reason} {drill.tip}</p>
      <Card className="space-y-2 text-center">
        <Chip tone="blue">Item {pos + 1} of {order.length}</Chip>
        <p lang="zh-CN" className="zh text-5xl font-bold text-ink" data-testid="drill-text">{item.zh}</p>
        <p className="text-xl text-ink">{item.pinyin}</p>
        <p className="text-base text-ink-soft">{item.en}</p>
        {contrast && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <span className="text-base text-ink">vs <span lang="zh-CN" className="zh font-semibold">{contrast.zh}</span> {contrast.pinyin} ({contrast.en})</span>
            <Button variant="secondary" size="sm" onClick={() => void playModel(contrast.zh, { voice, ssmlRef: ssml ? `drill:${drill.id}:${index}:contrast` : undefined })}>▶ {contrast.zh}</Button>
          </div>
        )}
      </Card>
      <PracticePanel item={practice} voice={voice} cue={drillCue(drill.target)} onScored={onScored}
        renderExtra={isSoundDrill(drill.target) ? () => <p className="text-base text-ink">{drill.tip}</p> : undefined} />
      <Button className="w-full" size="lg" variant={results[String(index)] !== undefined ? "primary" : "secondary"} onClick={next} data-testid="drill-next">
        {pos >= order.length - 1 ? "Finish drill ▸" : "Next item →"}
      </Button>
    </div>
  );
}
