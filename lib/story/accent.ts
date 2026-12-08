/**
 * Family-accent clips for the Accent Listening game. The partner's family speaks with
 * a light eastern-Anhui accent: n/l merged (牛奶 heard as "liu lai") and -eng heard as
 * -en (生姜 as "shen jiang"). Azure can say a word "with the accent" if we give it the
 * heard syllables through an SSML phoneme tag; we keep the intended word's tones.
 *
 *   accentPhonemes("牛奶", "liu lai") → ph "liu 2 lai 3"
 *   → <phoneme alphabet="sapi" ph="liu 2 lai 3">牛奶</phoneme>
 */
import { syllables } from "@/lib/zh/text";

/** Returns null when the heard syllables don't line up one-to-one with the Han characters. */
export function accentPhonemes(zh: string, heard: string): { sapi: string; ssmlInner: string } | null {
  const syls = syllables(zh);
  const heardSyls = heard.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (syls.length === 0 || heardSyls.length !== syls.length) return null;
  if (!heardSyls.every((s) => /^[a-zü]{1,6}$/.test(s))) return null;
  // SAPI's zh-CN phone set writes ü as v and the neutral tone as 5.
  const sapi = heardSyls.map((s, i) => `${s.replace(/ü/g, "v")} ${syls[i]!.tone === 0 ? 5 : syls[i]!.tone}`).join(" ");
  const hanOnly = [...zh].filter((c) => /\p{Script=Han}/u.test(c)).join("");
  return { sapi, ssmlInner: `<phoneme alphabet="sapi" ph="${sapi}">${hanOnly}</phoneme>` };
}

/** "liu lai" or "侬好 (nong ho)" → the pinyin-ish part only; null when not Mandarin syllables. */
export function heardSyllables(heard: string): string | null {
  const inParens = heard.match(/\(([a-zü ]+)\)/i)?.[1];
  const s = (inParens ?? heard).trim().toLowerCase();
  return /^[a-zü ]+$/.test(s) ? s : null;
}
