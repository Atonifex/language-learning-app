/**
 * Daily 15 session plan (spec 6.2). The planner builds an ordered list of steps that
 * fits the minutes available; the client saves progress after every step so a
 * session can stop anywhere and resume exactly there.
 */
import { z } from "zod";

export const Mood = z.enum(["low", "ok", "great"]);
export type Mood = z.infer<typeof Mood>;

export const StepKind = z.enum(["warmup_review", "story_beat", "upgrade_report", "accent_drill", "bonus", "news", "free_talk"]);
export type StepKind = z.infer<typeof StepKind>;

export const SessionStep = z.object({
  id: z.string(),
  kind: StepKind,
  minutes: z.number().min(0.5),
  title: z.string(),
  payload: z.record(z.string(), z.unknown()).default({}),
  done: z.boolean().default(false),
});
export type SessionStep = z.infer<typeof SessionStep>;

export const SessionPlan = z.object({
  id: z.string(),
  date: z.string(), // YYYY-MM-DD in the learner's timezone
  minutes: z.number().int().min(5).max(60),
  mood: Mood,
  steps: z.array(SessionStep).min(1),
  currentStep: z.number().int().min(0).default(0),
  stepState: z.record(z.string(), z.unknown()).default({}), // per-step resume state
  startedAt: z.string(),
  endedAt: z.string().optional(),
  // Foreground time actually spent in the session (ms). A session paused at 8 am and
  // finished at 6 pm has a wall-clock span of 10 hours but maybe 14 active minutes;
  // Progress should prefer this when it is present.
  activeMs: z.number().int().min(0).optional(),
});
export type SessionPlan = z.infer<typeof SessionPlan>;
