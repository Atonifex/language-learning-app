"use client";
/**
 * Context shared by every beat in the player: the story, the learner's names (for
 * {partnerName}), the difficulty dial and per-character voice settings. Keeps the
 * beat components small and free of prop drilling.
 */
import { createContext, useContext } from "react";
import type { DialSettings } from "@/lib/story/difficulty";
import type { PlayableStory } from "@/lib/story/types";

export type StoryCtx = {
  story: PlayableStory;
  names: { partnerName: string; learnerName: string };
  dial: DialSettings;
  showEnglish: boolean;
  fill: (s: string) => string;
  voiceFor: (speaker: string) => { voice?: string; rate?: number; style?: string };
};

export const StoryContext = createContext<StoryCtx | null>(null);

export function useStory(): StoryCtx {
  const c = useContext(StoryContext);
  if (!c) throw new Error("useStory must be used inside <StoryContext.Provider>");
  return c;
}
