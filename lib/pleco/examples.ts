/**
 * Background example-sentence backfill. Kept Pleco words become notes immediately (so
 * triage never waits); this worker then asks /api/notes/examples for two sentences per
 * word, 10 words per call, and adds them to the notes. Once a note has a sentence it
 * also gains a cloze card (ensureCards).
 *
 * Runs one batch chain at a time, stops quietly when offline or over budget, and picks
 * up where it left off next time (it just looks for word notes without sentences).
 */
import { ApiError, postJson } from "@/lib/client/api";
import { db, localWrite } from "@/lib/local/db";
import { getLearnerModel } from "@/lib/local/profile";
import { ExamplesResponse } from "@/lib/srs/api-schemas";
import { cleanSentences, ensureCards, type StoredNote } from "@/lib/srs/factory";

export const BATCH_SIZE = 10;
let running: Promise<number> | null = null;

/** Word notes still missing example sentences, oldest first. */
async function pending(limit: number): Promise<StoredNote[]> {
  const notes = await db().notes.where("kind").equals("word").filter((n) => n.payload.sentences.length === 0 && !n.tags.includes("examples:none")).limit(limit).toArray();
  return notes as StoredNote[];
}

/**
 * Fill in examples for up to `max` notes. Safe to call often: concurrent calls share
 * the running chain. Resolves with the number of notes updated.
 */
export function backfillExamples(max = 200): Promise<number> {
  running ??= run(max).finally(() => { running = null; });
  return running;
}

async function run(max: number): Promise<number> {
  let updated = 0;
  const { hskBand } = await getLearnerModel();
  while (updated < max) {
    const batch = await pending(BATCH_SIZE);
    if (batch.length === 0) break;
    let res: ExamplesResponse;
    try {
      res = await postJson("/api/notes/examples", { hskBand, words: batch.map((n) => ({ zh: n.payload.zh.slice(0, 20), pinyin: n.payload.pinyin?.slice(0, 60), en: n.payload.en.slice(0, 200) })) }, ExamplesResponse);
    } catch (err) {
      // Offline, budget or server trouble: try again another time.
      if (err instanceof ApiError) break;
      break;
    }
    const byZh = new Map(res.items.map((it) => [it.zh, cleanSentences(it.sentences)]));
    const next = batch.map((n) => {
      const sentences = byZh.get(n.payload.zh) ?? [];
      // Mark words the model returned nothing usable for, so we don't retry them forever.
      return sentences.length ? { ...n, payload: { ...n.payload, sentences } } : { ...n, tags: [...n.tags, "examples:none"] };
    });
    await localWrite("notes", next);
    for (const n of next) if (n.payload.sentences.length) await ensureCards(n);
    updated += next.length;
  }
  return updated;
}
