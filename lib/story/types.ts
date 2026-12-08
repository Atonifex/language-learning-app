/**
 * Client-safe story types shared by the player, the library and the API routes.
 *
 * Why a `PlayableStory` on top of `StoryBible`: the player has to run four kinds of
 * story (authored zh bibles, Story Remix mini-stories, Life Hook rehearsal chapters
 * and the legacy Spanish scenes). They differ in shape (a remix has 3 chapters, not
 * 5 acts; a Spanish story has no cast meters), so every source is normalised into
 * this one flat structure and the player only ever knows about it.
 */
import { z } from "zod";
import { BilingualLine, Character, Chapter, DialogueLine, LevelBand, PrimerTale } from "@/lib/schemas";

export type StorySource = "bible" | "remix" | "legacy" | "lifehook";

export type PlayableChapter = Chapter & { act: number; actTitle: string };

export type PlayableStory = {
  slug: string;
  lang: "zh" | "es";
  source: StorySource;
  title: { zh: string; en: string };
  tagline: string;
  level: LevelBand;
  levelMax?: LevelBand;
  status: "complete" | "skeleton";
  themes: string[];
  contentRules?: string;
  setting: { place: string; time: string; description: string };
  cast: Character[];
  chapters: PlayableChapter[];
  primerTales: PrimerTale[];
  patterns: string[];
  rewards: { phrasePack?: string; postcard?: string; companionUnlock?: string };
  /** Server signature for content the server generated (remix, life hooks); see server/story/sign.ts. */
  sig?: string;
};

/** Library card data (server side; progress is merged in on the client from IndexedDB). */
export type StorySummary = {
  slug: string;
  lang: "zh" | "es";
  source: StorySource;
  title: { zh: string; en: string };
  tagline: string;
  level: LevelBand;
  levelMax?: LevelBand;
  status: "complete" | "skeleton";
  themes: string[];
  chapterCount: number;
  /** Chapters with beats; skeleton stories may have none yet ("coming soon"). */
  playableChapters: number;
  firstChapterId: string;
  chapters: { id: string; number: number; title: { zh: string; en: string }; cliffhanger: string; act: number }[];
  cast: { id: string; name: string; emoji: string }[];
  rewards: PlayableStory["rewards"];
};

/** Side quest (content/zh/stories/side-quests.json): a 2-4 minute standalone live scene. */
export const SideQuest = z.object({
  id: z.string(),
  title: z.object({ zh: z.string(), en: z.string() }),
  minutes: z.number(),
  setup_en: z.string(),
  goal: BilingualLine,
  character: z.object({ name: z.string(), role: z.string(), speechStyle: z.string(), voiceGender: z.enum(["male", "female"]) }),
  openingLine: BilingualLine,
  successCriteria: z.array(z.string()).min(1),
  targetPatterns: z.array(z.string()).default([]),
  vocab: z.array(z.string()).default([]),
});
export type SideQuest = z.infer<typeof SideQuest>;

/** A generated passage for a `generated` beat (validated on the server). */
export const GeneratedPassage = z.object({
  lines: z.array(DialogueLine).min(1).max(14),
  /** English plot note shown above mock/fallback passages so no plot point is lost. */
  note: z.string().optional(),
  knownShare: z.number().min(0).max(1).optional(),
  attempts: z.number().int().min(0).default(1),
  fallback: z.boolean().default(false),
  mock: z.boolean().default(false),
});
export type GeneratedPassage = z.infer<typeof GeneratedPassage>;

/**
 * Identifies a live scene without ever sending a prompt. The server rebuilds the
 * character instructions from its own content (or from server-signed content for
 * remix/life-hook stories), which closes the "open proxy" hole the audit found.
 */
export const SceneRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("beat"), slug: z.string().max(80), chapterId: z.string().max(60), beatId: z.string().max(60) }),
  z.object({ kind: z.literal("side_quest"), id: z.string().max(60) }),
  z.object({ kind: z.literal("companion"), slug: z.string().max(80), characterId: z.string().max(40) }),
]);
export type SceneRef = z.infer<typeof SceneRef>;

/** Server-signed story content the client hands back (remix / life hook stories). */
export const SignedContent = z.object({ story: z.unknown(), sig: z.string().max(200) });
export type SignedContent = z.infer<typeof SignedContent>;

/** What the client may tell the server about memory: bounded learner data, never instructions. */
export const MemoryContext = z.object({
  facts: z.array(z.string().max(140)).max(10).default([]),
  relationship: z.number().min(0).max(100).optional(),
  mood: z.string().max(30).optional(),
});
export type MemoryContext = z.infer<typeof MemoryContext>;

/** One line of a scene transcript. */
export const SceneLine = z.object({
  speaker: z.string().max(40), // "you", a character id, or "narrator"
  zh: z.string().max(500),
  en: z.string().max(500).optional(),
});
export type SceneLine = z.infer<typeof SceneLine>;

/** Static description of a live scene as the UI needs it (built on the server). */
export type SceneInfo = {
  title: string;
  goal: { zh: string; en: string };
  successCriteria: string[];
  openingLine: { speaker: string; zh: string; en: string };
  hints: { zh: string; en: string }[];
  targetPatterns: string[];
  maxMinutes: number;
  characters: { id: string; name: string; emoji: string; azureVoice?: string; gender: "male" | "female" }[];
  lang: "zh" | "es";
};

/** Ivan's own production inside a chapter; the Upgrade Report runs over these. */
export type Turn = { text: string; situation?: string; beatId: string; at: string };

/** Difficulty dial per story (spec 6.4). */
export type DialLevel = "B1" | "B1+" | "B2";

/** The slice of the learner model routes accept (bounded; never free text). */
export const LearnerBrief = z.object({
  estLevel: LevelBand.default("B1"),
  hskBand: z.number().int().min(1).max(7).default(4),
  weakPoints: z.array(z.string().max(40)).max(10).default([]),
  structuresUsed: z.array(z.string().max(40)).max(40).default([]),
});
export type LearnerBrief = z.infer<typeof LearnerBrief>;

/**
 * A leech word (failed 8 times, flagged "use it in a story") to work into the next
 * generated passage (spec 6.3: leeches get a story placement, because an emotionally
 * salient moment is the classic rescue for a word that won't stick).
 */
export const LeechWord = z.object({
  zh: z.string().min(1).max(12),
  en: z.string().max(80).optional(),
  /** An example sentence from the note (the leech kit's fresh example), if any. */
  example: z.string().max(120).optional(),
});
export type LeechWord = z.infer<typeof LeechWord>;
export const MAX_LEECH_WORDS = 3;

/** Run state routes may see (flags and meters only). */
export const RunBrief = z.object({
  flags: z.record(z.string().max(60), z.union([z.boolean(), z.string().max(80), z.number()])).default({}),
  meters: z.record(z.string().max(40), z.number()).default({}),
});
export type RunBrief = z.infer<typeof RunBrief>;

/** A display name the learner set (partner name); letters only, short. */
export const SafeName = z.string().max(16).regex(/^[\p{L}\p{M} ·'-]+$/u);
