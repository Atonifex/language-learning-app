/**
 * Reads the rehearsal chapter stored on a Life Hook (M7 saves the signed PlayableStory
 * from POST /api/lifehook in `hook.chapter`). Pure shape check: the signature itself is
 * verified on the server whenever the content is sent back (server/story/sign.ts).
 */
import type { LifeHook } from "@/lib/local/db";
import type { PlayableStory } from "@/lib/story/types";

export function lifeHookStoryOf(hook: Pick<LifeHook, "id" | "chapter">): PlayableStory | null {
  const s = hook.chapter as Partial<PlayableStory> | null | undefined;
  if (!s || typeof s !== "object") return null;
  if (s.slug !== `lifehook-${hook.id}` || s.source !== "lifehook") return null;
  if (typeof s.sig !== "string" || !s.sig) return null;
  if (!Array.isArray(s.chapters) || !s.chapters.some((c) => Array.isArray(c?.beats) && c.beats.length > 0)) return null;
  if (!Array.isArray(s.cast) || !s.title) return null;
  return s as PlayableStory;
}
