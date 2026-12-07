/**
 * Shared primitives used by every schema: language codes, levels, registers and
 * small reusable shapes like a bilingual line. Keeping them in one file means a
 * story bible, a card and a feedback item all agree on what "B1+" or "casual" means.
 */
import { z } from "zod";

/** Languages the app supports. Mandarin is primary; Spanish sits behind the toggle. */
export const LanguageCode = z.enum(["zh", "es"]);
export type LanguageCode = z.infer<typeof LanguageCode>;

/** CEFR-style bands we use for difficulty. "+" bands let stories sit between levels. */
export const LevelBand = z.enum(["A2", "B1", "B1+", "B2", "B2+", "C1"]);
export type LevelBand = z.infer<typeof LevelBand>;

/** HSK 3.0 has levels 1-6 plus a combined 7-9 band; we store 7 for "7-9". */
export const HskLevel = z.number().int().min(1).max(7);
export type HskLevel = z.infer<typeof HskLevel>;

/** Social register of an utterance or character line. */
export const Register = z.enum(["formal", "polite", "neutral", "casual", "slang", "online", "literary"]);
export type Register = z.infer<typeof Register>;

/**
 * A line of target-language text with optional pinyin and English.
 * Pinyin is optional because the app can generate it with pinyin-pro; authors only
 * fill it in when a reading is ambiguous (多音字 like 还/行/长).
 */
export const BilingualLine = z.object({
  zh: z.string().min(1),
  pinyin: z.string().optional(),
  en: z.string().min(1),
});
export type BilingualLine = z.infer<typeof BilingualLine>;

/** ISO timestamp string. We keep dates as strings across the wire and in IndexedDB. */
export const IsoDate = z.string().datetime({ offset: true }).or(z.string().datetime());
