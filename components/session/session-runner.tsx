"use client";
/**
 * The Daily 15 runner (spec 6.2): mood check → plan → steps in order → end screen.
 *
 * State lives in one SessionPlan, written to IndexedDB (localWrite → also synced) on
 * every step change and every sub-step a step reports through `save`. Opening
 * /session resumes today's unfinished plan at its current step with its saved step
 * state, so a reload, a phone call or a killed tab costs nothing (design principle 4).
 *
 * Time: only foreground time counts (a 1-second ticker while the tab is visible, capped
 * per tick), flushed into plan.activeMs with every save, so Progress sees real minutes
 * even when a session is paused at breakfast and finished at night.
 */
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Mood, SessionPlan } from "@/lib/schemas";
import { newId } from "@/lib/local/db";
import { getProfile } from "@/lib/local/profile";
import { useUi } from "@/lib/store/ui";
import { gatherPlannerInputs } from "@/lib/session/inputs";
import { planSession, toTier } from "@/lib/session/planner";
import { addActiveTime, completeStep, END_KEY, finishSession, getStepState, isFinished, loadSession, persist, resumableSession, withStepState } from "@/lib/session/store";
import type { SessionMinutes } from "@/lib/session/types";
import { Button, Card } from "@/components/ui/primitives";
import { AccentStep } from "./accent-step";
import { EndScreen, type EndSummary } from "./end-screen";
import { MoodCheck } from "./mood-check";
import { ReportStep } from "./report-step";
import { StepHeader } from "./step-header";
import { StoryStep } from "./story-step";
import { WarmupStep } from "./warmup-step";
import type { StepProps } from "./types";

type Phase = "loading" | "mood" | "planning" | "run" | "end";

/** Max foreground time credited per tick: a tab left open on the table isn't practice. */
const TICK_MS = 1000;

export function SessionRunner() {
  const router = useRouter();
  const doneId = useSearchParams().get("done");
  const toast = useUi((s) => s.toast);
  const [phase, setPhase] = useState<Phase>("loading");
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [defaultMinutes, setDefaultMinutes] = useState<SessionMinutes>(15);
  const planRef = useRef<SessionPlan | null>(null);
  const activeMs = useRef(0);

  // Foreground-time ticker.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible" && planRef.current && !planRef.current.endedAt) activeMs.current += TICK_MS; }, TICK_MS);
    return () => clearInterval(id);
  }, []);

  /** The one writer: apply a transition, credit foreground time, persist. */
  const update = useCallback((fn: (p: SessionPlan) => SessionPlan) => {
    const cur = planRef.current;
    if (!cur) return null;
    let next = fn(cur);
    if (!cur.endedAt) { next = addActiveTime(next, activeMs.current); activeMs.current = 0; }
    planRef.current = next;
    setPlan(next);
    persist(next).catch(() => toast("Couldn't save your progress on this device.", "bad"));
    return next;
  }, [toast]);

  // Flush time when the app goes to the background (the next open may be hours away).
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden" && activeMs.current > 0) update((p) => p); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [update]);

  // Open: the finished session (?done=id), else today's unfinished one, else the mood check.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const finished = doneId ? await loadSession(doneId) : undefined;
      const resume = finished && isFinished(finished) ? finished : await resumableSession();
      const profile = await getProfile();
      if (!alive) return;
      setDefaultMinutes(toTier(profile.dailyMinutes));
      if (resume) {
        planRef.current = resume;
        setPlan(resume);
        setPhase(isFinished(resume) ? "end" : "run");
      } else {
        setPhase("mood");
      }
    })();
    return () => { alive = false; };
  }, [doneId]);

  const start = async (mood: Mood, minutes: SessionMinutes) => {
    setPhase("planning");
    try {
      const inputs = await gatherPlannerInputs({ id: newId("s"), minutes, mood });
      const p = planSession(inputs);
      await persist(p);
      activeMs.current = 0;
      planRef.current = p;
      setPlan(p);
      setPhase("run");
    } catch {
      toast("Couldn't build today's session. Try again.", "bad");
      setPhase("mood");
    }
  };

  const advance = useCallback((stepId: string, o: { skipped?: boolean; result?: Record<string, unknown> }) => {
    const next = update((p) => {
      const n = completeStep(p, stepId, o);
      return n.currentStep >= n.steps.length ? finishSession(n) : n;
    });
    window.scrollTo({ top: 0 });
    if (next && isFinished(next)) {
      setPhase("end");
      // The URL remembers the finished session, so a reload shows the same end screen.
      router.replace(`/session?done=${encodeURIComponent(next.id)}`);
    }
  }, [update, router]);

  const step = plan && phase === "run" ? plan.steps[plan.currentStep] : undefined;
  const stepId = step?.id;

  // Stable per-step callbacks, so step components can keep them in effect deps.
  const save = useMemo<StepProps["save"]>(() => (patch) => {
    if (!stepId) return;
    update((p) => withStepState(p, stepId, typeof patch === "function" ? patch(getStepState(p, stepId)) : patch));
  }, [stepId, update]);
  const done = useCallback((result?: Record<string, unknown>) => { if (stepId) advance(stepId, { result }); }, [stepId, advance]);
  const onSummary = useCallback((s: EndSummary) => { update((p) => ({ ...p, stepState: { ...p.stepState, [END_KEY]: s } })); }, [update]);

  if (phase === "loading") return <div className="h-64 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Opening your session" />;
  if (phase === "mood" || phase === "planning") return <MoodCheck defaultMinutes={defaultMinutes} onStart={(m, min) => void start(m, min)} busy={phase === "planning"} />;
  if (phase === "end" && plan) return <EndScreen plan={plan} onSummary={onSummary} />;
  if (!plan || !step) {
    return <Card className="space-y-3"><p className="text-base">This session couldn&apos;t be opened.</p><Button className="w-full" onClick={() => setPhase("mood")}>Start a new one</Button></Card>;
  }

  const props: StepProps = { plan, step, state: getStepState(plan, step.id), save, done };
  return (
    <div className="space-y-4" data-testid="session-runner" data-step-kind={step.kind}>
      <StepHeader plan={plan} onSkip={() => advance(step.id, { skipped: true })} />
      <div key={step.id}>
        {step.kind === "warmup_review" && <WarmupStep {...props} />}
        {step.kind === "story_beat" && <StoryStep {...props} />}
        {step.kind === "upgrade_report" && <ReportStep {...props} />}
        {step.kind === "accent_drill" && <AccentStep {...props} />}
        {!["warmup_review", "story_beat", "upgrade_report", "accent_drill"].includes(step.kind) && (
          <Card className="space-y-3"><p className="text-base">This step type isn&apos;t playable here yet.</p><Button className="w-full" onClick={() => done()}>Continue ▸</Button></Card>
        )}
      </div>
    </div>
  );
}
