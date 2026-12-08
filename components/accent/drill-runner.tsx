"use client";
/**
 * One accent drill set: "Say it" (listen → record → tuner, verdicts, Azure accuracy,
 * one tip → retry → next item) and, for sets with minimal pairs, "Hear it" (listening
 * discrimination rounds). Neutral-tone items also offer a side-by-side of the full-tone
 * and neutral readings (东西 dōngxī vs dōngxi), voiced through the SSML allowlist.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { drillCue, expectedForItem, getDrill, isSoundDrill, needsSsml, pairItems } from "@/lib/accent/drills";
import { playModel } from "@/lib/accent/audio";
import type { AttemptAnalysis } from "@/lib/accent/analyze";
import { Discrimination, type PairRound } from "./discrimination";
import { PracticePanel } from "./practice-panel";
import { useModelVoice } from "./use-model-voice";

export function DrillRunner({ id, only }: { id: string; only?: number[] }) {
  const drill = getDrill(id)!;
  const [voice] = useModelVoice();
  const order = useMemo(() => (only?.filter((i) => i < drill.items.length) ?? drill.items.map((_, i) => i)), [only, drill]);
  const [pos, setPos] = useState(0);
  const [tab, setTab] = useState<"say" | "hear">("say");
  const [showWhy, setShowWhy] = useState(false);
  const [results, setResults] = useState<Record<number, number>>({});
  const pairs = useMemo(() => pairItems(drill), [drill]);
  const micro = Boolean(only);

  const index = order[Math.min(pos, order.length - 1)]!;
  const item = drill.items[index]!;
  const ssml = needsSsml(drill);
  const practice = useMemo(() => ({
    text: item.zh,
    expected: expectedForItem(drill, item),
    ref: `accent:${drill.id}:${index}`,
    drillTarget: drill.target,
    ssmlRef: ssml ? `drill:${drill.id}:${index}:main` : undefined,
  }), [drill, item, index, ssml]);
  const contrast = pairs.find((p) => p.index === index)?.contrast;

  const rounds: PairRound[] = useMemo(() => pairs.map((p) => ({
    a: { zh: p.item.zh, pinyin: p.item.pinyin, en: p.item.en, ssmlRef: ssml ? `drill:${drill.id}:${p.index}:main` : undefined },
    b: { zh: p.contrast.zh, pinyin: p.contrast.pinyin, en: p.contrast.en, ssmlRef: ssml ? `drill:${drill.id}:${p.index}:contrast` : undefined },
    why: drill.tip,
  })), [pairs, drill, ssml]);

  const onScored = (a: AttemptAnalysis) => setResults((r) => ({ ...r, [index]: a.scores.accent ?? a.scores.tone }));
  const finished = micro && pos >= order.length;
  const cleanCount = Object.values(results).filter((v) => v >= 85).length;

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <Link href={micro ? "/accent" : "/accent/drill"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← {micro ? "Accent Lab" : "Drills"}</Link>
        <h1 className="text-2xl font-extrabold">{drill.title}</h1>
        {micro && <Chip tone="blue">2-minute drill · {order.length} items</Chip>}
        <button onClick={() => setShowWhy((v) => !v)} className="block min-h-11 text-base font-semibold text-accent-ink underline" aria-expanded={showWhy}>
          {showWhy ? "Hide the why" : "Why this matters"}
        </button>
        {showWhy && <p className="text-base text-ink">{drill.explanation_en}</p>}
      </header>

      {rounds.length >= 3 && !micro && (
        <div role="tablist" className="flex rounded-2xl border border-line bg-canvas p-1">
          {([["say", "Say it"], ["hear", "Hear it"]] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={clsx("min-h-11 flex-1 rounded-xl text-base font-bold", tab === k ? "bg-accent text-white" : "text-ink-soft")}>
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === "hear" ? (
        <Discrimination rounds={rounds} voice={voice} target={drill.target} />
      ) : finished ? (
        <Card className="space-y-3 text-center" data-testid="micro-done">
          <p className="text-3xl font-extrabold">{cleanCount}/{order.length} clean</p>
          <p className="text-lg">{cleanCount === order.length ? "Every item landed. This one is moving toward fixed." : "Logged. The ones that slipped come back in a later drill."}</p>
          <Link href="/accent" className="flex min-h-12 items-center justify-center rounded-2xl bg-accent px-5 font-semibold text-white">Done</Link>
        </Card>
      ) : (
        <>
          <Card className="space-y-2 text-center">
            <p className="text-sm font-semibold text-ink-soft">Item {pos + 1} of {order.length}</p>
            <p lang="zh-CN" className="zh text-5xl font-bold text-ink" data-testid="drill-text">{item.zh}</p>
            <p className="text-xl text-ink">{item.pinyin}</p>
            <p className="text-base text-ink-soft">{item.en}</p>
            {contrast && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <span className="text-base text-ink">vs <span lang="zh-CN" className="zh font-semibold">{contrast.zh}</span> {contrast.pinyin} ({contrast.en})</span>
                {ssml && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void playModel(contrast.zh, { voice, ssmlRef: `drill:${drill.id}:${index}:contrast` })}>▶ Full tones</Button>
                    <Button variant="secondary" size="sm" onClick={() => void playModel(item.zh, { voice, ssmlRef: `drill:${drill.id}:${index}:main` })}>▶ Neutral</Button>
                  </>
                )}
                {!ssml && <Button variant="secondary" size="sm" onClick={() => void playModel(contrast.zh, { voice })}>▶ {contrast.zh}</Button>}
              </div>
            )}
          </Card>
          <PracticePanel
            item={practice}
            voice={voice}
            cue={drillCue(drill.target)}
            onScored={onScored}
            renderExtra={isSoundDrill(drill.target) ? () => <p className="text-base text-ink">{drill.tip}</p> : undefined}
          />
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" disabled={pos === 0} onClick={() => setPos((p) => Math.max(0, p - 1))}>← Prev</Button>
            <Button variant={results[index] !== undefined ? "primary" : "secondary"} className="flex-1" data-testid="next-item"
              disabled={!micro && pos >= order.length - 1}
              onClick={() => setPos((p) => p + 1)}>
              {micro && pos === order.length - 1 ? "Finish" : "Next →"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
