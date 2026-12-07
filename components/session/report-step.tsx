"use client";
/**
 * Step 3, the Upgrade Report: the top 3 fixes over today's lines (story turns + wrong
 * card answers), each with a "Say it" re-attempt from <UpgradeReportView>. The report
 * goes through the M3 wrapper (<StoryUpgradeReport>: getUpgradeReport with an offline
 * fallback, error log, automatic cards), and is saved in the step state once it
 * arrives, so a reload shows the same report instead of asking for a new one.
 */
import { useEffect, useState } from "react";
import type { UpgradeReport } from "@/lib/schemas";
import { Button, Card } from "@/components/ui/primitives";
import { UpgradeReportView } from "@/components/feedback";
import { StoryUpgradeReport } from "@/components/story/upgrade-report";
import { getStepState } from "@/lib/session/store";
import { ReportPayload } from "@/lib/session/types";
import { reportTurns, wrongCardAnswers, type ReportTurn } from "@/lib/session/report";
import type { Turn } from "@/lib/story/types";
import type { StepProps } from "./types";

export type ReportStepState = { report: UpgradeReport; turns: ReportTurn[] };

export function ReportStep({ plan, step, state, save, done }: StepProps<ReportStepState>) {
  const payload = ReportPayload.parse(step.payload);
  const [turns, setTurns] = useState<ReportTurn[] | null>(state.turns ?? null);

  useEffect(() => {
    if (state.turns) return;
    let alive = true;
    void (async () => {
      const saved = payload.storyStepId ? getStepState<{ turns: Turn[] }>(plan, payload.storyStepId).turns : undefined;
      const storyTurns = Array.isArray(saved) ? saved : [];
      const wrong = payload.includeCards ? await wrongCardAnswers(plan) : [];
      const t = reportTurns(storyTurns, wrong);
      if (!alive) return;
      setTurns(t);
      save({ turns: t });
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- collect the lines once

  if (!turns) return <div className="h-40 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Collecting your lines" />;
  if (turns.length === 0) {
    return (
      <Card className="space-y-3" data-testid="report-empty">
        <p className="text-base">No lines of yours to upgrade today: the scene was skipped and no card answers missed. Tomorrow&apos;s report picks up from here.</p>
        <Button className="w-full" onClick={() => done({ priorities: 0 })}>Continue ▸</Button>
      </Card>
    );
  }
  return (
    <div className="space-y-3" data-testid="report-step">
      <p className="text-base text-ink">Say each upgraded sentence aloud once. Saying it is what makes it stick.</p>
      {state.report ? (
        <UpgradeReportView report={state.report} onMakeCards={null} context="scene" />
      ) : (
        <StoryUpgradeReport turns={turns} context="scene" onReady={(r) => save({ report: r })} />
      )}
      <Button className="w-full" size="lg" onClick={() => done({ priorities: state.report?.priorities.length ?? 0 })} data-testid="report-done">Done ▸</Button>
    </div>
  );
}
