/**
 * Curriculum schemas (spec section "Curriculum framework"): ~80 structures, 8 content
 * packs, can-do goals and the fast-speech library. All stored as JSON under
 * content/zh/curriculum and validated by `npm run content:validate`.
 */
import { z } from "zod";
import { BilingualLine, HskLevel, LevelBand, Register } from "./common";

export const PatternCategory = z.enum([
  "logic_contrast", "attitude_adverb", "complement", "emphasis_focus",
  "opinion_framing", "feeling_compulsion", "ba_passive", "time_sequence", "other",
]);

export const Pattern = z.object({
  id: z.string().regex(/^[a-z0-9_-]+$/), // ascii slug, e.g. "jiran_jiu"
  pattern: z.string(), // e.g. 既然…就…
  pinyin: z.string(),
  category: PatternCategory,
  hsk: HskLevel,
  cefr: LevelBand,
  register: Register,
  meaning_en: z.string(),
  usage_notes: z.string(),
  examples: z.array(BilingualLine).min(3),
  commonErrors: z.array(z.string()).default([]),
  // Template for pattern-swap drills: slots in braces, e.g. "既然{reason}，就{action}吧"
  drillTemplate: z.string().optional(),
  sources: z.array(z.string()).default([]),
});
export type Pattern = z.infer<typeof Pattern>;

export const PackItemKind = z.enum(["word", "chunk", "sentence", "pattern_ref", "fast_speech", "register"]);
export const PackItem = z.object({
  id: z.string(),
  kind: PackItemKind,
  zh: z.string(),
  pinyin: z.string().optional(),
  en: z.string(),
  notes: z.string().optional(),
  register: Register.optional(),
  hsk: HskLevel.optional(),
  tags: z.array(z.string()).default([]),
  examples: z.array(BilingualLine).default([]),
  storyHooks: z.array(z.string()).default([]), // story slugs or chapter ids that use it
});
export type PackItem = z.infer<typeof PackItem>;

export const ContentPack = z.object({
  id: z.string(),
  title: z.object({ zh: z.string(), en: z.string() }),
  description: z.string(),
  items: z.array(PackItem).min(10),
});
export type ContentPack = z.infer<typeof ContentPack>;

export const CanDo = z.object({
  id: z.string(),
  domain: z.enum(["family", "daily_life", "friends", "travel", "business", "media", "accent"]),
  by: z.enum(["2027-03", "2027-06"]),
  text_en: z.string(),
  evidence: z.string(), // how the app decides it is achieved
});
export type CanDo = z.infer<typeof CanDo>;

/** Careful vs natural speech pair for the fast-speech decoder (spec 6.7). */
export const FastSpeechItem = z.object({
  id: z.string(),
  careful: z.string(), // 这样子
  natural: z.string(), // 酱紫 (written form if one exists)
  carefulPinyin: z.string(),
  naturalRomanization: z.string(), // jiàngzǐ / "m'men"
  en: z.string(),
  notes: z.string(),
  register: Register,
  verified: z.boolean(), // set true only after the language auditor approves
});
export type FastSpeechItem = z.infer<typeof FastSpeechItem>;

/** Accent drill set (spec 6.7). */
export const AccentDrill = z.object({
  id: z.string(),
  title: z.string(),
  target: z.enum(["half_third", "third_sandhi", "yi_bu_sandhi", "neutral_tone", "u_umlaut", "n_ng", "aspiration", "e_vowel", "apical_i", "tone2_tone3", "intonation"]),
  explanation_en: z.string(),
  tip: z.string(),
  items: z.array(z.object({
    zh: z.string(),
    pinyin: z.string(),
    en: z.string(),
    contrastWith: z.string().optional(), // minimal pair partner
  })).min(4),
});
export type AccentDrill = z.infer<typeof AccentDrill>;
