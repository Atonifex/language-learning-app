/**
 * Shadowing material: dialogue lines spoken by MALE characters in the story bibles
 * (spec 6.7: male model voice, 5-10 second clips). Shadowing a male speaker's rhythm
 * and particles also feeds the register goal (6.8). Pure, so the route handler and
 * tests share it.
 */
import type { StoryBible } from "@/lib/schemas";

export type ShadowLine = {
  id: string; // `${slug}:${chapterId}:${beatId}:${n}`
  story: string;
  storyTitle: string;
  speaker: string;
  speakerName: string;
  voice: string; // the character's Azure voice (male)
  style?: string;
  zh: string;
  en: string;
  chars: number;
  estSec: number; // at normal speed
};

/** Natural TTS speed is about 4.5 syllables per second, so 5-10 s ≈ 22-45 characters. */
export const SEC_PER_CHAR = 0.22;
const MIN_CHARS = 22;
const MAX_CHARS = 45;

const hanCount = (s: string) => [...s].filter((c) => /\p{Script=Han}/u.test(c)).length;

export function shadowLines(bible: StoryBible): ShadowLine[] {
  const male = new Map(bible.cast.filter((c) => c.voice?.gender === "male").map((c) => [c.id, c]));
  const out: ShadowLine[] = [];
  for (const act of bible.acts ?? []) {
    for (const ch of act.chapters) {
      for (const beat of ch.beats ?? []) {
        const lines = beat.type === "dialogue" ? beat.lines : beat.type === "choice" ? beat.options.flatMap((o) => o.response ?? []) : [];
        // Beat ids repeat across chapters (every chapter has a "b1"), so the chapter id
        // is part of the line id.
        lines.forEach((l, n) => {
          const c = male.get(l.speaker);
          if (!c) return;
          const chars = hanCount(l.zh);
          if (chars < MIN_CHARS || chars > MAX_CHARS) return;
          out.push({
            id: `${bible.meta.slug}:${ch.id}:${beat.id}:${n}`,
            story: bible.meta.slug,
            storyTitle: bible.meta.title.zh,
            speaker: c.id,
            speakerName: c.name,
            voice: c.voice.azureVoice ?? "zh-CN-YunxiNeural",
            style: c.voice.style,
            zh: l.zh,
            en: l.en,
            chars,
            estSec: Math.round(chars * SEC_PER_CHAR * 10) / 10,
          });
        });
      }
    }
  }
  return out;
}

/** Split a long line into breath groups at punctuation (for per-chunk scoring). */
export function breathGroups(zh: string): string[] {
  return zh.split(/(?<=[，。！？；：,!?;])/u).map((s) => s.trim()).filter((s) => hanCount(s) > 0);
}
