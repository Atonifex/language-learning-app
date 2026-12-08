/**
 * Notes and cards (spec 6.3 and the data model). A note is the thing being learned
 * (a word, sentence, pattern…). One note fans out into several cards, one per card
 * type, and each card carries its own FSRS memory state. This mirrors Anki's
 * note/card split, which is what lets "Listening" and "Say It" for the same word
 * be scheduled independently.
 */
import { z } from "zod";
import { BilingualLine, HskLevel, LanguageCode, Register } from "./common";

export const NoteKind = z.enum(["word", "sentence", "pattern", "chunk", "fast_speech", "register"]);
export type NoteKind = z.infer<typeof NoteKind>;

export const NoteSource = z.enum(["pleco", "story", "news", "upgrade_report", "manual", "partner", "curriculum", "error_log", "placement"]);
export type NoteSource = z.infer<typeof NoteSource>;

export const CardType = z.enum(["cloze", "listening", "say_it", "pattern", "tone", "register", "fast_speech", "recognition"]);
export type CardType = z.infer<typeof CardType>;

export const NotePayload = z.object({
  zh: z.string(), // headword or sentence (simplified)
  traditional: z.string().optional(),
  pinyin: z.string().optional(),
  en: z.string(), // short gloss
  literal: z.string().optional(), // literal gloss for the card back
  usageNote: z.string().optional(),
  register: Register.optional(),
  sentences: z.array(BilingualLine).default([]), // example sentences (studied in context)
  patternId: z.string().optional(),
  // register cards: textbook/neutral form and the casual male form
  registerPair: z.object({ textbook: z.string(), casual: z.string() }).optional(),
  fastSpeech: z.object({ careful: z.string(), natural: z.string() }).optional(),
  audioKey: z.string().optional(),
});
export type NotePayload = z.infer<typeof NotePayload>;

export const Note = z.object({
  id: z.string(),
  lang: LanguageCode,
  kind: NoteKind,
  payload: NotePayload,
  source: NoteSource,
  sourceRef: z.string().optional(), // e.g. "story:meet-the-family/ch3" or Pleco category
  tags: z.array(z.string()).default([]),
  hsk: HskLevel.optional(),
  createdAt: z.string(),
});
export type Note = z.infer<typeof Note>;

/** FSRS memory state, field names match ts-fsrs so we can pass it straight through. */
export const FsrsState = z.object({
  due: z.string(),
  stability: z.number(),
  difficulty: z.number(),
  elapsed_days: z.number(),
  scheduled_days: z.number(),
  learning_steps: z.number().default(0),
  reps: z.number().int(),
  lapses: z.number().int(),
  state: z.number().int().min(0).max(3), // 0 New, 1 Learning, 2 Review, 3 Relearning
  last_review: z.string().optional(),
});
export type FsrsState = z.infer<typeof FsrsState>;

export const Card = z.object({
  id: z.string(),
  noteId: z.string(),
  cardType: CardType,
  fsrs: FsrsState,
  suspended: z.boolean().default(false),
  leech: z.boolean().default(false),
  createdAt: z.string(),
});
export type Card = z.infer<typeof Card>;

export const Rating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]); // Again, Hard, Good, Easy
export type Rating = z.infer<typeof Rating>;

export const ReviewLog = z.object({
  id: z.string(),
  cardId: z.string(),
  rating: Rating,
  suggestedRating: Rating.optional(),
  responseMs: z.number().int().min(0),
  answer: z.unknown().optional(),
  feedbackId: z.string().optional(),
  reviewedAt: z.string(),
  before: FsrsState,
  after: FsrsState,
});
export type ReviewLog = z.infer<typeof ReviewLog>;
