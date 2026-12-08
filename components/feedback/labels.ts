/**
 * Human labels and colour tones for feedback categories and chip verdicts, shared by
 * every feedback component so the wording is consistent across the app.
 */
import type { ChipVerdict, FeedbackCategory, FeedbackItem } from "@/lib/schemas";
import { isSuggestion } from "@/lib/feedback/signature";

export const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  grammar: "Grammar",
  word_choice: "Word choice",
  register: "Register",
  naturalness: "Natural phrasing",
  pronunciation: "Pronunciation",
  tone: "Tone",
  fluency: "Fluency",
  complexity: "Level up",
  comprehension: "Meaning",
};

export const VERDICT_LABEL: Record<ChipVerdict, string> = {
  green: "Natural",
  amber: "Better way",
  red: "Fix this",
};

export type Tone = "green" | "amber" | "red" | "blue" | "gold";

/** Colour for one item: red = meaning-breaking, amber = unnatural/register, blue = upgrade or suggestion. */
export function itemTone(item: FeedbackItem): Tone {
  if (isSuggestion(item)) return "blue";
  if (item.severity === 1) return "red";
  if (item.severity === 2 || item.category === "register") return "amber";
  return item.category === "complexity" ? "gold" : "blue";
}

/** Tailwind classes per tone: dark text on a tint background (AA contrast, never grey on colour). */
export const TONE_CLASS: Record<Tone, string> = {
  green: "bg-good-tint text-good border-good/30",
  amber: "bg-warn-tint text-warn border-warn/30",
  red: "bg-bad-tint text-bad border-bad/30",
  blue: "bg-accent-tint text-accent-ink border-accent/30",
  gold: "bg-gold-tint text-gold border-gold/30",
};

export const VERDICT_TONE: Record<ChipVerdict, Tone> = { green: "green", amber: "amber", red: "red" };
