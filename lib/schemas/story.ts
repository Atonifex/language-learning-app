/**
 * Story bible schema (spec 6.4). A bible fixes the plot spine, cast, key lines and
 * target structures; the runtime generator fills scene prose around it. Stories are
 * authored as JSON in content/<lang>/stories/<slug>/bible.json and validated here.
 *
 * Design choice: beats are a discriminated union on `type`, so the player UI can
 * switch on beat.type with full type safety and the validator can check each kind.
 */
import { z } from "zod";
import { BilingualLine, LevelBand, Register } from "./common";

export const GameId = z.enum([
  "menu_rush", "tone_sniper", "sentence_forge", "upgrade_it", "say_it_like_a_local",
  "speed_decoder", "shadow_chase", "toast_master", "haggle", "directions_dash",
  "gist_grab", "debate_corner", "retell", "phone_call", "chengyu_duel",
  // story-specific mini-games
  "family_tree", "forms_of_address", "slang_decode", "accent_listening",
]);
export type GameId = z.infer<typeof GameId>;

export const MeterKind = z.enum(["trust", "respect", "affection", "warmth", "face"]);
export type MeterKind = z.infer<typeof MeterKind>;

export const Character = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  name: z.string(), // may contain {partnerName}
  nameEn: z.string().optional(),
  age: z.number().int().min(5).max(110),
  role: z.string(),
  bio: z.string(),
  personality: z.string(),
  speechStyle: z.string(), // how they talk: pace, fillers, catchphrases
  register: Register,
  voice: z.object({
    gender: z.enum(["male", "female"]),
    azureVoice: z.string().optional(), // e.g. zh-CN-YunjianNeural
    style: z.string().optional(),
    rate: z.number().min(0.5).max(1.5).optional(),
  }),
  accentFeatures: z.array(z.string()).default([]), // e.g. "n/l merger", "-eng → -en"
  meter: z.object({ kind: MeterKind, start: z.number().min(0).max(100) }).optional(),
  companionSkill: z.enum(["slang_wit", "culture_chengyu", "business", "male_banter", "accent_rhythm", "family"]).optional(),
  relationshipArc: z.string().optional(),
  isRomanceable: z.boolean().default(false),
  portraitPrompt: z.string().optional(), // fixed reference description for consistent images
});
export type Character = z.infer<typeof Character>;

/** Effects a choice applies to the run: meter deltas and flags. */
export const Effects = z.object({
  meters: z.record(z.string(), z.number()).optional(), // characterId → delta
  flags: z.record(z.string(), z.union([z.boolean(), z.string(), z.number()])).optional(),
});
export type Effects = z.infer<typeof Effects>;

/** Optional gate on a beat or option, used for branch convergence. */
export const Condition = z.object({
  flags: z.record(z.string(), z.union([z.boolean(), z.string(), z.number()])).optional(),
  meterMin: z.record(z.string(), z.number()).optional(),
  meterMax: z.record(z.string(), z.number()).optional(),
});
export type Condition = z.infer<typeof Condition>;

export const DialogueLine = BilingualLine.extend({
  speaker: z.string(), // character id, "narrator" or "you"
  emotion: z.string().optional(),
  keyLine: z.boolean().optional(), // memorable line where a target structure lands
});
export type DialogueLine = z.infer<typeof DialogueLine>;

const beatBase = {
  id: z.string(),
  requires: Condition.optional(),
};

export const NarrationBeat = z.object({ ...beatBase, type: z.literal("narration"), text: z.array(BilingualLine).min(1), illustrationPrompt: z.string().optional() });
export const DialogueBeat = z.object({ ...beatBase, type: z.literal("dialogue"), lines: z.array(DialogueLine).min(1) });
export const ChoiceBeat = z.object({
  ...beatBase,
  type: z.literal("choice"),
  prompt: BilingualLine,
  branchId: z.string().optional(), // set when this choice is one of the story's 2-3 branch points
  options: z.array(z.object({
    id: z.string(),
    zh: z.string(), // options are written in Chinese so choosing requires understanding
    en: z.string(),
    effects: Effects.optional(),
    response: z.array(DialogueLine).optional(), // immediate reaction
    requires: Condition.optional(),
  })).min(2).max(4),
});
export const SpeakBeat = z.object({
  ...beatBase,
  type: z.literal("speak"),
  prompt: BilingualLine, // situation; Ivan must produce a line
  modelAnswers: z.array(z.string()).min(1),
  targetPattern: z.string().optional(),
  character: z.string().optional(),
});
export const LiveSceneBeat = z.object({
  ...beatBase,
  type: z.literal("live_scene"),
  characters: z.array(z.string()).min(1),
  goal: BilingualLine,
  successCriteria: z.array(z.string()).min(1),
  openingLine: DialogueLine,
  hints: z.array(BilingualLine).min(1), // first: simpler Chinese; later: English
  targetPatterns: z.array(z.string()).default([]),
  maxMinutes: z.number().max(4).default(4),
  onSuccess: Effects.optional(),
  onFail: Effects.optional(),
});
export const ChallengeBeat = z.object({
  ...beatBase,
  type: z.literal("challenge"),
  game: GameId,
  framing: BilingualLine, // how the game appears inside the fiction
  config: z.record(z.string(), z.unknown()).default({}),
  targets: z.array(z.string()).default([]),
  onSuccess: Effects.optional(),
});
export const PrimerTaleBeat = z.object({ ...beatBase, type: z.literal("primer_tale"), taleId: z.string() });
export const GeneratedBeat = z.object({
  ...beatBase,
  type: z.literal("generated"),
  brief: z.string(), // what must happen; Claude writes the prose at runtime
  characters: z.array(z.string()).default([]),
  targetPatterns: z.array(z.string()).default([]),
  maxChars: z.number().int().min(40).max(600).default(220),
});
export const CliffhangerBeat = z.object({ ...beatBase, type: z.literal("cliffhanger"), text: z.array(BilingualLine).min(1) });

export const Beat = z.discriminatedUnion("type", [
  NarrationBeat, DialogueBeat, ChoiceBeat, SpeakBeat, LiveSceneBeat, ChallengeBeat, PrimerTaleBeat, GeneratedBeat, CliffhangerBeat,
]);
export type Beat = z.infer<typeof Beat>;
export type BeatType = Beat["type"];

export const Chapter = z.object({
  id: z.string(),
  number: z.number().int().min(1),
  title: z.object({ zh: z.string(), en: z.string() }),
  summary: z.string(),
  hook: z.string(), // what grabs attention in the first 60 seconds
  cliffhanger: z.string(), // reason to come back
  estMinutes: z.number().min(3).max(10),
  targets: z.object({
    patterns: z.array(z.string()).default([]),
    vocab: z.array(z.string()).default([]),
    canDo: z.array(z.string()).default([]),
    culture: z.array(z.string()).default([]),
  }),
  beats: z.array(Beat).default([]), // skeleton bibles may leave this empty
});
export type Chapter = z.infer<typeof Chapter>;

export const ActName = z.enum(["exposition", "rising_action", "climax", "falling_action", "resolution"]);
export const Act = z.object({
  number: z.number().int().min(1).max(5),
  name: ActName,
  title: z.string(),
  chapters: z.array(Chapter).min(1),
});
export type Act = z.infer<typeof Act>;

export const PrimerTale = z.object({
  id: z.string(),
  title: z.object({ zh: z.string(), en: z.string() }),
  source: z.string(), // e.g. "卧薪尝胆 (Spring and Autumn period)"
  parallel: z.string(), // how it mirrors the story moment
  lines: z.array(BilingualLine).default([]), // 2-4 minute retelling; empty in skeletons
  chengyu: z.array(z.string()).default([]),
});
export type PrimerTale = z.infer<typeof PrimerTale>;

export const StoryBible = z.object({
  meta: z.object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    lang: z.enum(["zh", "es"]).default("zh"),
    title: z.object({ zh: z.string(), en: z.string() }),
    tagline: z.string(),
    level: LevelBand,
    levelMax: LevelBand.optional(),
    themes: z.array(z.string()).min(1),
    status: z.enum(["complete", "skeleton"]),
    contentRules: z.string().optional(), // e.g. romance fade-to-black note
  }),
  setting: z.object({ place: z.string(), time: z.string(), description: z.string() }),
  cast: z.array(Character).min(2),
  curriculum: z.object({
    patterns: z.array(z.string()).min(1), // pattern ids from content/zh/curriculum/patterns.json
    vocabDomains: z.array(z.string()).default([]),
    registerGoals: z.array(z.string()).default([]),
    cultureNotes: z.array(z.string()).default([]),
  }),
  branchPoints: z.array(z.object({ id: z.string(), chapterId: z.string(), description: z.string() })).max(4),
  primerTales: z.array(PrimerTale).min(1),
  acts: z.array(Act).length(5),
  rewards: z.object({
    phrasePack: z.string().optional(),
    postcard: z.string().optional(),
    companionUnlock: z.string().optional(),
  }).default({}),
});
export type StoryBible = z.infer<typeof StoryBible>;
