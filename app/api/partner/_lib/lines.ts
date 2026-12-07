/**
 * Picks the lines a partner can voice from a story chapter: everything spoken by a
 * female cast member (dialogue, choice reactions, live-scene openers). Each line gets
 * a stable key "<beatId>/<index>" so recordings can be matched back to the line.
 */
import type { StoryBible } from "@/lib/schemas";

export type Line = { key: string; speaker: string; speakerName: string; zh: string; en: string; emotion?: string };

/** Lines spoken by female cast members in one chapter (dialogue beats and choice reactions). */
export function femaleLines(bible: StoryBible, chapterId: string): Line[] {
  const cast = new Map(bible.cast.map((c) => [c.id, c]));
  const chapter = bible.acts.flatMap((a) => a.chapters).find((c) => c.id === chapterId);
  if (!chapter) return [];
  const out: Line[] = [];
  const push = (key: string, l: { speaker: string; zh: string; en: string; emotion?: string }) => {
    const c = cast.get(l.speaker);
    if (c?.voice.gender === "female") out.push({ key, speaker: l.speaker, speakerName: c.name, zh: l.zh, en: l.en, emotion: l.emotion });
  };
  for (const b of chapter.beats) {
    if (b.type === "dialogue") b.lines.forEach((l, i) => push(`${b.id}/${i}`, l));
    if (b.type === "choice") b.options.forEach((o) => o.response?.forEach((l, i) => push(`${b.id}/${o.id}/${i}`, l)));
    if (b.type === "live_scene") push(`${b.id}/open`, b.openingLine);
  }
  return out;
}

