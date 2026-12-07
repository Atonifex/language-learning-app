/**
 * Onboarding progress (spec 6.1: under 15 minutes, skippable, resumable).
 *
 * One JSON value in kv `onboarding.state` holds where he is in each step, so closing
 * the app mid-way reopens exactly there: the Narrator card he was on (with the
 * answers so far) and the placement section with every answer given. When steps 1
 * and 2 are both done or skipped, kv `onboarding.done` is set to true; the Today
 * screen reads that key to decide whether to send him here first. Sort the Pile
 * (step 3) is optional and never blocks "done".
 *
 * The transitions are pure functions (unit-tested); the kv helpers wrap them.
 */
import { kvGet, kvSet } from "@/lib/local/db";
import { saveProfile } from "@/lib/local/profile";
import type { Goal, PinyinMode } from "@/lib/schemas";
import type { GridState } from "@/lib/placement/grid";
import type { PlacementResults } from "@/lib/placement/learner-model";
import type { z } from "zod";

export const STATE_KEY = "onboarding.state";
export const DONE_KEY = "onboarding.done";

export type StepId = "narrator" | "placement" | "sort";
export type StepStatus = "todo" | "in_progress" | "done" | "skipped";

export const NARRATOR_CARDS = ["hello", "partner", "goals", "minutes", "pinyin", "voice", "ready"] as const;
export type NarratorCard = (typeof NARRATOR_CARDS)[number];

export type NarratorDraft = {
  partnerName?: string;
  goals?: z.infer<typeof Goal>[];
  dailyMinutes?: number;
  pinyinMode?: PinyinMode;
  modelVoice?: string;
  preferMale?: boolean;
};

export const PLACEMENT_SECTIONS = ["intro", "grid", "listening", "reading", "speaking", "readaloud", "summary"] as const;
export type PlacementSection = (typeof PLACEMENT_SECTIONS)[number];

export type PlacementProgress = {
  section: PlacementSection;
  seed: number;
  grid?: GridState;
  results: PlacementResults;
  skipped: PlacementSection[]; // sections he chose to skip (shown in the summary)
  finalized: boolean; // outcome saved (learner model, error log): never twice
};

export type OnboardingState = {
  version: 1;
  steps: Record<StepId, StepStatus>;
  narrator: { card: number; draft: NarratorDraft };
  placement: PlacementProgress;
  updatedAt: string;
};

export function initialState(seed = 1): OnboardingState {
  return {
    version: 1,
    steps: { narrator: "todo", placement: "todo", sort: "todo" },
    narrator: { card: 0, draft: {} },
    placement: { section: "intro", seed, results: { listening: [], reading: [], accent: [] }, skipped: [], finalized: false },
    updatedAt: new Date(0).toISOString(),
  };
}

const settled = (s: StepStatus) => s === "done" || s === "skipped";

/** Steps 1 and 2 done or skipped; Sort the Pile is optional. */
export function isOnboardingDone(s: OnboardingState): boolean {
  return settled(s.steps.narrator) && settled(s.steps.placement);
}

/** A step's status can't go backwards from done/skipped to in-progress by merely opening it. */
export function setStep(s: OnboardingState, step: StepId, status: StepStatus): OnboardingState {
  if (status === "in_progress" && settled(s.steps[step])) return s;
  return { ...s, steps: { ...s.steps, [step]: status } };
}

/** Where "Continue" on the hub should go: the first required step not settled. */
export function nextStep(s: OnboardingState): StepId | null {
  if (!settled(s.steps.narrator)) return "narrator";
  if (!settled(s.steps.placement)) return "placement";
  return null;
}

export function stepHref(step: StepId): string {
  return step === "sort" ? "/onboarding/sort" : `/onboarding/${step}`;
}

export function setNarratorCard(s: OnboardingState, card: number, draft: NarratorDraft = {}): OnboardingState {
  const c = Math.max(0, Math.min(NARRATOR_CARDS.length - 1, card));
  return setStep({ ...s, narrator: { card: c, draft: { ...s.narrator.draft, ...draft } } }, "narrator", "in_progress");
}

export function updatePlacement(s: OnboardingState, patch: Partial<PlacementProgress>): OnboardingState {
  return setStep({ ...s, placement: { ...s.placement, ...patch } }, "placement", "in_progress");
}

/** Skip one placement section and move to the next one. */
export function skipSection(s: OnboardingState, section: PlacementSection): OnboardingState {
  const i = PLACEMENT_SECTIONS.indexOf(section);
  const next = PLACEMENT_SECTIONS[Math.min(PLACEMENT_SECTIONS.length - 1, i + 1)]!;
  return updatePlacement(s, { section: next, skipped: [...new Set([...s.placement.skipped, section])] });
}

/** Restart a step from scratch (the hub's "Redo"). */
export function resetStep(s: OnboardingState, step: "narrator" | "placement", seed = Date.now() % 1_000_000): OnboardingState {
  const fresh = initialState(seed);
  return step === "narrator"
    ? { ...s, narrator: fresh.narrator, steps: { ...s.steps, narrator: "in_progress" } }
    : { ...s, placement: fresh.placement, steps: { ...s.steps, placement: "in_progress" } };
}

// ---------------------------------------------------------------------------
// kv persistence
// ---------------------------------------------------------------------------

export async function loadOnboarding(): Promise<OnboardingState> {
  const raw = await kvGet<Partial<OnboardingState> | null>(STATE_KEY, null);
  if (!raw || raw.version !== 1) return initialState(Date.now() % 1_000_000);
  const base = initialState(raw.placement?.seed ?? 1);
  return { ...base, ...raw, steps: { ...base.steps, ...raw.steps }, narrator: { ...base.narrator, ...raw.narrator }, placement: { ...base.placement, ...raw.placement } };
}

/**
 * Save the state, and keep `onboarding.done` and the profile's onboarding fields in
 * step with it (the Today screen and the sync to Supabase read those).
 */
export async function saveOnboarding(s: OnboardingState): Promise<OnboardingState> {
  const next = { ...s, updatedAt: new Date().toISOString() };
  const wasDone = await kvGet<boolean>(DONE_KEY, false);
  await kvSet(STATE_KEY, next);
  const done = isOnboardingDone(next);
  if (done !== wasDone) await kvSet(DONE_KEY, done);
  if (done && !wasDone) await saveProfile({ onboardedAt: next.updatedAt, onboardingStep: "done" });
  return next;
}

/** Load → transform → save, for one-line updates from the screens. */
export async function updateOnboarding(fn: (s: OnboardingState) => OnboardingState): Promise<OnboardingState> {
  return saveOnboarding(fn(await loadOnboarding()));
}
