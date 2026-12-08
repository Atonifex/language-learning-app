/**
 * Converts validated story content into the player's PlayableStory shape, and finds
 * beats inside it. Pure and client-safe: the server uses it for bibles, the Remix and
 * Life Hook generators use it for their output, and tests use it directly.
 */
import type { Beat, Chapter, StoryBible } from "@/lib/schemas";
import type { PlayableChapter, PlayableStory, StorySummary } from "./types";
import { characterEmoji } from "./avatar";

export function bibleToPlayable(b: StoryBible): PlayableStory {
  return {
    slug: b.meta.slug,
    lang: b.meta.lang,
    source: "bible",
    title: b.meta.title,
    tagline: b.meta.tagline,
    level: b.meta.level,
    levelMax: b.meta.levelMax,
    status: b.meta.status,
    themes: b.meta.themes,
    contentRules: b.meta.contentRules,
    setting: b.setting,
    cast: b.cast,
    chapters: b.acts.flatMap((a) => a.chapters.map((c): PlayableChapter => ({ ...c, act: a.number, actTitle: a.title }))),
    primerTales: b.primerTales,
    patterns: b.curriculum.patterns,
    rewards: b.rewards,
  };
}

export function summarize(s: PlayableStory): StorySummary {
  return {
    slug: s.slug,
    lang: s.lang,
    source: s.source,
    title: s.title,
    tagline: s.tagline,
    level: s.level,
    levelMax: s.levelMax,
    status: s.status,
    themes: s.themes,
    chapterCount: s.chapters.length,
    playableChapters: s.chapters.filter((c) => c.beats.length > 0).length,
    firstChapterId: s.chapters[0]?.id ?? "",
    chapters: s.chapters.map((c) => ({ id: c.id, number: c.number, title: c.title, cliffhanger: c.cliffhanger, act: c.act })),
    cast: s.cast.map((c) => ({ id: c.id, name: c.name, emoji: characterEmoji(c) })),
    rewards: s.rewards,
  };
}

export function findChapter(s: Pick<PlayableStory, "chapters">, chapterId: string): PlayableChapter | undefined {
  return s.chapters.find((c) => c.id === chapterId);
}

export function findBeat(s: Pick<PlayableStory, "chapters">, chapterId: string, beatId: string): { chapter: PlayableChapter; beat: Beat; index: number } | undefined {
  const chapter = findChapter(s, chapterId);
  if (!chapter) return undefined;
  const index = chapter.beats.findIndex((b) => b.id === beatId);
  if (index < 0) return undefined;
  return { chapter, beat: chapter.beats[index]!, index };
}

/** Wrap standalone chapters (Remix, Life Hooks) into a PlayableStory. */
export function chaptersToPlayable(base: Omit<PlayableStory, "chapters">, chapters: Chapter[]): PlayableStory {
  return { ...base, chapters: chapters.map((c, i) => ({ ...c, number: i + 1, act: Math.min(5, i + 1), actTitle: c.title.en })) };
}

/** Replace {partnerName}/{learnerName} in any string (server-side prompts use this too). */
export function fillNames(text: string, names: { partnerName?: string; learnerName?: string }): string {
  return text.replaceAll("{partnerName}", names.partnerName ?? "小雨").replaceAll("{learnerName}", names.learnerName ?? "Ivan");
}
