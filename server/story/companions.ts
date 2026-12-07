/**
 * Companions (spec principle 5): recurring characters who each own a skill track
 * (bro for banter, elder for culture and chengyu, fixer for business, singer for
 * accent and rhythm). Read from the bibles' `companionSkill`; the partner is excluded
 * on purpose (an AI stand-in for a real person's partner is not something to build).
 *
 * `firstChapterId` is where Ivan first meets them, so the client can unlock a
 * companion once that chapter is completed (or when a story's reward grants them).
 */
import "server-only";
import { characterEmoji } from "@/lib/story/avatar";
import { getPlayable, zhSlugs } from "./content";

export type CompanionInfo = {
  slug: string;
  storyTitle: { zh: string; en: string };
  id: string;
  name: string;
  nameEn?: string;
  age: number;
  role: string;
  skill: string;
  emoji: string;
  firstChapterId: string | null;
  starter: boolean;
};

export const SKILL_LABEL: Record<string, string> = {
  slang_wit: "Slang and wit",
  culture_chengyu: "Culture and chengyu",
  business: "Business and negotiation",
  male_banter: "Male banter",
  accent_rhythm: "Accent and rhythm",
  family: "Family etiquette",
};

/** Starter companion so Free Talk is never empty on day one: Grandma, the storyteller. */
const STARTER = "meet-the-family:grandma";

export async function listCompanions(): Promise<CompanionInfo[]> {
  const out: CompanionInfo[] = [];
  for (const slug of await zhSlugs()) {
    const story = await getPlayable(slug);
    for (const c of story.cast) {
      if (!c.companionSkill || c.id === "partner") continue;
      const first = story.chapters.find((ch) => ch.beats.some((b) => (b.type === "dialogue" && b.lines.some((l) => l.speaker === c.id)) || (b.type === "live_scene" && b.characters.includes(c.id))));
      out.push({
        slug, storyTitle: story.title, id: c.id, name: c.name, nameEn: c.nameEn, age: c.age, role: c.role,
        skill: SKILL_LABEL[c.companionSkill] ?? c.companionSkill, emoji: characterEmoji(c),
        firstChapterId: first?.id ?? null, starter: `${slug}:${c.id}` === STARTER,
      });
    }
  }
  return out;
}
