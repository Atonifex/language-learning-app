/**
 * Request/response contracts for the cards API routes, shared by the route handlers
 * (server) and the callers (browser). One zod schema per direction, so a malformed
 * AI reply is caught on the server and a stale client is caught at the edge.
 */
import { z } from "zod";
import { BilingualLine } from "@/lib/schemas";

// POST /api/notes/examples: 2 example sentences per word, batched (≤ 10 words per call).
export const ExamplesRequest = z.object({
  words: z.array(z.object({ zh: z.string().min(1).max(20), pinyin: z.string().max(60).optional(), en: z.string().max(200) })).min(1).max(10),
  hskBand: z.number().int().min(1).max(7).default(4),
});
export type ExamplesRequest = z.input<typeof ExamplesRequest>;

export const ExampleItem = z.object({ zh: z.string(), sentences: z.array(BilingualLine).min(1).max(3) });
export const ExamplesAi = z.object({ items: z.array(ExampleItem) });
export const ExamplesResponse = ExamplesAi.extend({ mock: z.boolean().default(false) });
export type ExamplesResponse = z.infer<typeof ExamplesResponse>;

// POST /api/cards/leech: rescue kit for a leech card (mnemonic + fresh example + story hook).
export const LeechRequest = z.object({
  zh: z.string().min(1).max(60),
  en: z.string().max(200),
  pinyin: z.string().max(80).optional(),
  kind: z.enum(["word", "sentence", "pattern", "chunk", "fast_speech", "register"]).default("word"),
  knownSentence: z.string().max(200).optional(), // the example he already has, so the new one differs
});
export type LeechRequest = z.input<typeof LeechRequest>;

export const LeechAi = z.object({
  mnemonic: z.string(), // vivid, short, built from the characters' parts or sound
  example: BilingualLine, // a fresh sentence in a new context
  storyHook: z.string(), // one line: a moment where a story character could use it
});
export const LeechResponse = LeechAi.extend({ mock: z.boolean().default(false) });
export type LeechResponse = z.infer<typeof LeechResponse>;
