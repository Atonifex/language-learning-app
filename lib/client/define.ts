/**
 * Tap-to-define data access. Checks the local lexicon first (Pleco import and HSK
 * list, available offline), then /api/define (CC-CEDICT on the server). Starring a
 * word queues it as a "learning" lexicon entry; the card factory (lib/srs/factory)
 * turns starred words into notes and cards.
 */
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { db, localWrite, type LexiconEntry } from "@/lib/local/db";
import { getJson } from "./api";

export const Definition = z.object({
  zh: z.string(),
  pinyin: z.string().optional(),
  en: z.string().optional(),
  hsk: z.number().optional(),
  traditional: z.string().optional(),
});
export type Definition = z.infer<typeof Definition>;

export async function lookup(word: string): Promise<Definition | null> {
  const local = await db().lexicon.get(word);
  if (local?.en) return { zh: local.zh, pinyin: local.pinyin, en: local.en, hsk: local.hsk, traditional: local.traditional };
  try {
    return await getJson(`/api/define?w=${encodeURIComponent(word)}`, Definition.nullable());
  } catch {
    return local ? { zh: local.zh, pinyin: local.pinyin, hsk: local.hsk } : null;
  }
}

export function useDefinition(word: string) {
  return useQuery({ queryKey: ["define", word], queryFn: () => lookup(word), staleTime: Infinity });
}

/**
 * Mark a word as wanted; the card factory picks up entries tagged "starred".
 * `source` records where he met the word (story, news...), so Progress can show
 * which reading feeds his vocabulary. An existing source (e.g. "pleco") wins,
 * because the first place a word entered the lexicon is the useful one.
 */
export async function starWord(word: string, def?: Definition, source: LexiconEntry["source"] = "story"): Promise<void> {
  const existing = await db().lexicon.get(word);
  const entry: LexiconEntry = {
    zh: word,
    pinyin: def?.pinyin ?? existing?.pinyin,
    en: def?.en ?? existing?.en,
    hsk: def?.hsk ?? existing?.hsk,
    traditional: def?.traditional ?? existing?.traditional,
    status: "learning",
    source: existing?.source ?? source,
    categories: existing?.categories,
    tags: [...new Set([...(existing?.tags ?? []), "starred"])],
    updatedAt: new Date().toISOString(),
  };
  await localWrite("lexicon", entry);
}
