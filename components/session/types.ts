/**
 * The contract between the session runner and each step component. A step reads its
 * own resume state, saves sub-step progress with `save` (merged into
 * plan.stepState[step.id] and written to IndexedDB at once), and calls `done` when
 * finished. Skipping is handled by the runner's header, so steps never need to.
 */
import type { SessionPlan, SessionStep } from "@/lib/schemas";

export type StepProps<S extends Record<string, unknown> = Record<string, unknown>> = {
  plan: SessionPlan;
  step: SessionStep;
  state: Partial<S>;
  /** Merge a patch (or a function of the latest state, for appends) into this step's state and persist it. */
  save: (patch: Partial<S> | ((prev: Partial<S>) => Partial<S>)) => void;
  done: (result?: Record<string, unknown>) => void;
};
