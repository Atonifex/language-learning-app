"use client";
/**
 * Feedback chips under one of Ivan's lines (spec 6.6 layer 2). Thin adapter over the
 * Feedback Engine's own <TurnChips> (components/feedback) so story screens, scenes and
 * games render chips exactly like the rest of the app; `pending` shows the skeleton
 * while the async turn feedback is still on its way.
 */
import type { TurnFeedback } from "@/lib/schemas";
import { TurnChips as EngineChips } from "@/components/feedback";

export function TurnChips({ feedback, pending, lang = "zh" }: { feedback?: TurnFeedback | null; pending?: boolean; lang?: "zh" | "es" }) {
  if (!pending && !feedback) return null;
  return <EngineChips feedback={feedback} loading={pending} lang={lang} className="mt-1.5" />;
}
