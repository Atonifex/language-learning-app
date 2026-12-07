"use client";
/**
 * Header shown above every Daily 15 step: which step, roughly how long, a progress bar
 * for the whole session, and the two escape hatches the spec requires: Skip (every
 * step is skippable) and Pause (state is already saved, so leaving is free).
 */
import Link from "next/link";
import type { SessionPlan } from "@/lib/schemas";
import { Button, ProgressBar } from "@/components/ui/primitives";

const KIND_ICON: Record<string, string> = { warmup_review: "🃏", story_beat: "📖", upgrade_report: "⬆️", accent_drill: "🎵", bonus: "🎁", news: "📰", free_talk: "💬" };

export function StepHeader({ plan, onSkip, busy }: { plan: SessionPlan; onSkip: () => void; busy?: boolean }) {
  const i = Math.min(plan.currentStep, plan.steps.length - 1);
  const step = plan.steps[i]!;
  return (
    <header className="space-y-2 border-b border-line pb-3" data-testid="step-header">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink" aria-label="Pause and go to Today">⏸ Pause</Link>
        <span className="text-sm font-semibold text-ink-soft" data-testid="step-count">Step {i + 1} of {plan.steps.length}</span>
        <Button variant="ghost" size="sm" onClick={onSkip} disabled={busy} data-testid="skip-step">Skip ▸</Button>
      </div>
      <div>
        <h1 className="text-xl font-extrabold text-ink" data-testid="step-title"><span aria-hidden>{KIND_ICON[step.kind] ?? "•"}</span> {step.title}</h1>
        <p className="text-sm text-ink-soft">about {step.minutes} min</p>
      </div>
      <ProgressBar value={plan.currentStep} max={plan.steps.length} label="Session progress" />
    </header>
  );
}
