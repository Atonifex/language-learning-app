"use client";
/**
 * The Upgrade Report at the end of a chapter, scene or Free Talk (spec 6.6 layer 4):
 * asks the Feedback Engine for ≤ 3 priorities over Ivan's own lines (with an offline
 * fallback), renders the shared <UpgradeReportView>, and creates the cards
 * automatically (spec: "automatic cards") the first time the report appears.
 */
import { useEffect, useRef, useState } from "react";
import type { AttemptContext, UpgradeReport } from "@/lib/schemas";
import { UpgradeReportView } from "@/components/feedback";
import { Card, Chip } from "@/components/ui/primitives";
import { makeCardsFromPriorities } from "@/lib/feedback/cards";
import { recordFeedback } from "@/lib/feedback/error-log";
import { safeReport } from "@/lib/story/feedback";
import { fetchPatterns } from "@/lib/story/client";

export function StoryUpgradeReport({ turns, targetPatterns = [], lang = "zh", context = "scene", onReady }: {
  turns: { text: string; situation?: string }[];
  targetPatterns?: string[];
  lang?: "zh" | "es";
  context?: AttemptContext;
  onReady?: (r: UpgradeReport) => void;
}) {
  const [report, setReport] = useState<(UpgradeReport & { mock?: boolean }) | null>(null);
  const [cards, setCards] = useState<number | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const started = useRef(false);

  useEffect(() => {
    if (started.current || turns.length === 0) return;
    started.current = true; // one report per mount, even under StrictMode double effects
    void fetchPatterns().then((m) => setLabels(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.pattern]))));
    void (async () => {
      const r = await safeReport({ context, turns: turns.slice(-40).map((t) => ({ text: t.text.slice(0, 500), situation: t.situation?.slice(0, 300) })), targetPatterns: targetPatterns.slice(0, 10), lang });
      setReport(r);
      onReady?.(r);
      void recordFeedback(r.priorities.map((p) => ({ category: p.category, severity: 2, original: p.said, corrected: p.corrected, natural: p.natural, advanced: p.advanced, explanation_en: p.why.split(/\s+/).slice(0, 25).join(" "), pattern_id: p.pattern_id, confidence: r.mock ? 0.5 : 0.8, acceptable_variants: [] })), { level: "report", data: r }).catch(() => undefined);
      if (r.priorities.length) {
        try {
          const res = await makeCardsFromPriorities(r.priorities, lang);
          setCards(res.created.length + res.merged.length);
        } catch {
          setCards(0);
        }
      }
    })();
  }, [turns, targetPatterns, lang, context, onReady]);

  if (turns.length === 0) return <Card><p className="text-base">No spoken lines this time, so there’s no report. Speak in the next scene to get one.</p></Card>;
  if (!report) return <div className="space-y-2" aria-busy="true" aria-label="Building your Upgrade Report"><div className="h-20 animate-pulse rounded-3xl bg-line" /><div className="h-32 animate-pulse rounded-3xl bg-line" /></div>;
  return (
    <div className="space-y-2" data-testid="upgrade-report">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-extrabold">Upgrade Report</h2>
        {report.mock && <Chip tone="neutral">offline check</Chip>}
        {cards !== null && cards > 0 && <Chip tone="green">✓ {cards} card{cards > 1 ? "s" : ""} added</Chip>}
      </div>
      <UpgradeReportView report={report} onMakeCards={null} context={context} lang={lang} patternLabel={(id) => labels[id] ?? id} />
    </div>
  );
}
