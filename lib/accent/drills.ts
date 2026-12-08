/**
 * The 11 accent drill sets (content/zh/curriculum/accent-drills.json), validated with
 * the curriculum schema, plus helpers the drill screen needs: parsing the minimal-pair
 * partner ("路 lù (road)"), the expected syllables for grading, and what kind of
 * practice each set gets.
 *
 * Tone sets are graded from pitch (our grader). Sound sets (ü, -n/-ng, aspiration, e,
 * buzzing i) can't be heard in a pitch track, so they lean on Azure accuracy plus
 * minimal-pair listening rounds: hearing the contrast reliably comes before producing it.
 */
import { z } from "zod";
import raw from "@/content/zh/curriculum/accent-drills.json";
import { AccentDrill } from "@/lib/schemas";
import { expectedSyllables } from "./expected";
import type { ExpectedSyllable } from "./tones";

export type DrillTarget = AccentDrill["target"];
export type DrillItem = AccentDrill["items"][number];

export const DRILLS: AccentDrill[] = z.array(AccentDrill).parse(raw);

export function getDrill(id: string): AccentDrill | undefined {
  return DRILLS.find((d) => d.id === id);
}

export function drillForTarget(target: string): AccentDrill | undefined {
  return DRILLS.find((d) => d.target === target);
}

/** Sets whose errors live in vowels/consonants rather than pitch. */
export const SOUND_TARGETS: DrillTarget[] = ["u_umlaut", "n_ng", "aspiration", "e_vowel", "apical_i"];

export function isSoundDrill(target: DrillTarget): boolean {
  return SOUND_TARGETS.includes(target);
}

export type Contrast = { zh: string; pinyin: string; en: string };

/** "东西 dōngxī (east and west)" / "你去。Nǐ qù. (You go.)" → parts. */
export function parseContrast(s: string | undefined): Contrast | null {
  if (!s) return null;
  const m = /^([\p{Script=Han}，。？！、]+)\s*(.*?)\s*\((.+)\)\s*$/u.exec(s.trim());
  if (!m) return null;
  return { zh: m[1]!, pinyin: m[2]!.trim(), en: m[3]!.trim() };
}

/** Expected syllables for grading a drill item (see expected.ts for why authored pinyin wins). */
export function expectedForItem(drill: Pick<AccentDrill, "target">, item: Pick<DrillItem, "zh" | "pinyin">): ExpectedSyllable[] {
  return expectedSyllables(item.zh, item.pinyin, { useSandhiFromLib: drill.target === "yi_bu_sandhi" });
}

/**
 * Items whose model audio should come from SSML with an explicit pinyin override:
 * neutral-tone pairs use the SAME characters with different tones (东西 dōngxi vs
 * dōngxī), so plain TTS would read both the same way.
 */
export function needsSsml(drill: Pick<AccentDrill, "target">): boolean {
  return drill.target === "neutral_tone";
}

/** Items that have a minimal-pair partner, for the listening discrimination round. */
export function pairItems(drill: AccentDrill): { index: number; item: DrillItem; contrast: Contrast }[] {
  return drill.items.flatMap((item, index) => {
    const contrast = parseContrast(item.contrastWith);
    return contrast ? [{ index, item, contrast }] : [];
  });
}

/** Short practical instruction shown above the record button for each set. */
export function drillCue(target: DrillTarget): string | null {
  switch (target) {
    case "aspiration":
      return "Tissue test: hold a tissue a few centimetres from your lips. On b, d, g, z, j, zh it should barely move; on p, t, k, c, q, ch it should flutter.";
    case "neutral_tone":
      return "Neutral syllables are about half as long and lighter. Compare the full-tone version with the neutral one.";
    case "half_third":
      return "Drop to the floor of your voice on the third-tone syllable and stay there. No rise back up.";
    case "third_sandhi":
      return "First of two third tones rises like a quick 'huh?'. Save the low dip for the last one.";
    case "u_umlaut":
      return "Say 'ee', freeze your tongue, then round your lips tight like a whistle: that is ü.";
    case "n_ng":
      return "-n: tongue tip up behind the teeth, short and front. -ng: tongue tip down, back of the tongue up, jaw open.";
    case "e_vowel":
      return "e is not 'eh': start like the 'u' in 'up', jaw relaxed, lips spread and unrounded.";
    case "apical_i":
      return "zhi chi shi ri zi ci si have no 'ee': hold the consonant and let it buzz.";
    case "tone2_tone3":
      return "Tone 2 rises straight away. Tone 3 alone goes down to the floor first, then comes up.";
    case "yi_bu_sandhi":
      return "Look ahead: before a fourth tone, 一 and 不 rise (yí, bú). Otherwise 一 falls (yì) and 不 stays bù.";
    case "intonation":
      return "Questions with 吗 don't need an English-style rise; keep 吗 short and light.";
  }
}

/** Human-readable label for drill targets (error-log keys and the home screen). */
export function targetLabel(target: string): string {
  return DRILLS.find((d) => d.target === target)?.title ?? target.replace(/_/g, " ");
}
