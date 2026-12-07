/** Render tests: the 1-tap mood check starts with the chosen minutes; the step header skips. */
import { afterEach, describe, expect, it, vi } from "vitest";

// NODE_ENV=production in the container loads React's production build (no act()).
vi.hoisted(() => { (process.env as Record<string, string>).NODE_ENV = "test"; });

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SessionPlan } from "@/lib/schemas";
import { MoodCheck } from "./mood-check";
import { StepHeader } from "./step-header";

afterEach(cleanup);

describe("MoodCheck", () => {
  it("one tap on a mood starts, with the default or the chosen minutes", () => {
    const onStart = vi.fn();
    render(<MoodCheck defaultMinutes={15} onStart={onStart} />);
    fireEvent.click(screen.getByTestId("mood-ok"));
    expect(onStart).toHaveBeenLastCalledWith("ok", 15);
    fireEvent.click(screen.getByTestId("minutes-5"));
    fireEvent.click(screen.getByTestId("mood-low"));
    expect(onStart).toHaveBeenLastCalledWith("low", 5);
  });
});

describe("StepHeader", () => {
  const plan: SessionPlan = {
    id: "s", date: "2026-12-07", minutes: 15, mood: "ok", currentStep: 1, stepState: {}, startedAt: "2026-12-07T08:00:00Z",
    steps: [
      { id: "a", kind: "warmup_review", minutes: 4, title: "Warm-up review", payload: {}, done: true },
      { id: "b", kind: "story_beat", minutes: 7, title: "Ch 1 · 虹桥出发", payload: {}, done: false },
    ],
  };
  it("shows the current step with progress, and Skip calls back", () => {
    const onSkip = vi.fn();
    render(<StepHeader plan={plan} onSkip={onSkip} />);
    expect(screen.getByTestId("step-count").textContent).toBe("Step 2 of 2");
    expect(screen.getByTestId("step-title").textContent).toContain("虹桥出发");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
    fireEvent.click(screen.getByTestId("skip-step"));
    expect(onSkip).toHaveBeenCalledOnce();
  });
});
