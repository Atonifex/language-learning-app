"use client";
/**
 * /onboarding overview (spec 6.1): three steps with their status. Steps 1 and 2 are
 * skippable and resume where he left off; step 3 (Sort the Pile) is optional and
 * lives at /onboarding/sort. Once 1 and 2 are done or skipped, `onboarding.done` is
 * set (onboarding-state.ts) and the overview offers the first Daily 15.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, haptic } from "@/components/ui/primitives";
import { loadState as loadSortState } from "@/lib/pleco/import";
import { getProfile } from "@/lib/local/profile";
import type { PinyinMode } from "@/lib/schemas";
import { LinkButton } from "./link-button";
import { NarratorSays } from "./narrator-says";
import { isOnboardingDone, loadOnboarding, nextStep, PLACEMENT_SECTIONS, NARRATOR_CARDS, resetStep, setStep, stepHref, updateOnboarding, type OnboardingState, type StepId, type StepStatus } from "./onboarding-state";

const STATUS: Record<StepStatus, { label: string; tone: "neutral" | "blue" | "green" | "amber" }> = {
  todo: { label: "To do", tone: "neutral" },
  in_progress: { label: "In progress", tone: "blue" },
  done: { label: "Done", tone: "green" },
  skipped: { label: "Skipped", tone: "amber" },
};

const STEPS: { id: StepId; n: number; title: string; zh: string; time: string; blurb: string }[] = [
  { id: "narrator", n: 1, title: "Meet the Narrator", zh: "认识说书人", time: "under 3 min", blurb: "Your partner's name, your goals, daily minutes, pinyin and voice." },
  { id: "placement", n: 2, title: "Placement", zh: "水平测试", time: "about 5 min", blurb: "Word grid, 3 listening clips, a short reading, 60 seconds of speaking, 3 read-aloud lines." },
  { id: "sort", n: 3, title: "Sort the Pile", zh: "整理生词", time: "optional · ~10 min", blurb: "Import your Pleco flashcards and swipe-sort them into cards." },
];

function progressNote(s: OnboardingState, id: StepId): string | null {
  if (s.steps[id] !== "in_progress") return null;
  if (id === "narrator") return `Card ${s.narrator.card + 1} of ${NARRATOR_CARDS.length}`;
  if (id === "placement") return `Part ${Math.max(1, PLACEMENT_SECTIONS.indexOf(s.placement.section))} of ${PLACEMENT_SECTIONS.length - 2}`;
  return null;
}

export function OnboardingHub() {
  const router = useRouter();
  const [state, setState] = useState<OnboardingState | null>(null);
  const [pinyin, setPinyin] = useState<PinyinMode>("tap");

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [s, sort, p] = await Promise.all([loadOnboarding(), loadSortState(), getProfile()]);
      // Sort the Pile keeps its own state; mirror its phase so the overview is honest.
      const sortStatus: StepStatus = sort.phase === "done" ? "done" : sort.phase === "upload" ? (s.steps.sort === "skipped" ? "skipped" : "todo") : "in_progress";
      const next = sortStatus !== s.steps.sort ? await updateOnboarding((x) => setStep(x, "sort", sortStatus)) : s;
      if (alive) { setState(next); setPinyin(p.pinyinMode); }
    })();
    return () => { alive = false; };
  }, []);

  const skip = async (id: StepId) => {
    haptic();
    setState(await updateOnboarding((s) => setStep(s, id, "skipped")));
  };

  // A retake starts a fresh, differently seeded placement; the old results stay in
  // the learner model until the new summary overwrites them.
  const retake = async () => {
    haptic();
    await updateOnboarding((s) => resetStep(s, "placement"));
    router.push("/onboarding/placement");
  };

  if (!state) return <p className="py-10 text-center text-ink-soft">Loading…</p>;
  const done = isOnboardingDone(state);
  const resume = nextStep(state);

  return (
    <div className="space-y-4" data-testid="onboarding-hub">
      <NarratorSays
        pinyinMode={pinyin}
        line={done
          ? { zh: "准备好了。故事已经开始了，就等你。", en: "All set. The story has started; it's only waiting for you." }
          : { zh: "欢迎！三步，十五分钟以内，随时可以停。", en: "Welcome! Three steps, under fifteen minutes. Stop any time; I'll remember where you were." }}
      />

      <ol className="space-y-3">
        {STEPS.map((step) => {
          const st = state.steps[step.id];
          const note = progressNote(state, step.id);
          const action = st === "todo" ? "Start" : st === "in_progress" ? "Continue" : step.id === "placement" && st === "done" ? "See my summary" : st === "skipped" ? "Do it now" : "Review";
          return (
            <li key={step.id}>
              <Card className={clsx("space-y-3", resume === step.id && "border-accent")} data-testid={`step-${step.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">Step {step.n} · {step.time}</p>
                    <h2 className="text-xl font-extrabold">{step.title} <span lang="zh-CN" className="zh text-lg font-semibold text-ink-soft">{step.zh}</span></h2>
                  </div>
                  <Chip tone={STATUS[st].tone} className="shrink-0 whitespace-nowrap" data-testid={`status-${step.id}`}>{STATUS[st].label}</Chip>
                </div>
                <p className="text-base text-ink">{step.blurb}</p>
                {note && <p className="text-base font-semibold text-accent-ink">{note}: picks up right there.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <LinkButton href={stepHref(step.id)} variant={resume === step.id || (step.id === "sort" && done) ? "primary" : "secondary"} testId={`go-${step.id}`}>{action}</LinkButton>
                  {step.id !== "sort" && (st === "todo" || st === "in_progress") && (
                    <Button variant="ghost" onClick={() => void skip(step.id)} data-testid={`skip-${step.id}`}>Skip for now</Button>
                  )}
                  {step.id === "placement" && st === "done" && (
                    <Button variant="ghost" onClick={() => void retake()} data-testid="retake-placement">Retake</Button>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ol>

      {done ? (
        <Card className="space-y-3 border-good/30 bg-good-tint" data-testid="onboarding-done">
          <p className="text-lg font-bold text-good">You&apos;re set up.</p>
          <p className="text-base text-ink">Sort the Pile is optional; you can do it any time from Cards.</p>
          <LinkButton href="/session" className="w-full" testId="start-daily">Start my first Daily 15</LinkButton>
          <LinkButton href="/" variant="secondary" className="w-full">Go to Today</LinkButton>
        </Card>
      ) : (
        <p className="text-center text-base text-ink-soft">Skipped steps use sensible defaults. You can come back here any time.</p>
      )}
    </div>
  );
}
