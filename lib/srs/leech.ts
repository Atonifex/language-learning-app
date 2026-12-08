/**
 * Leech rescue (client side). A leech has failed 8 times and was auto-suspended by
 * recordReview. Here Ivan can:
 *  - get a mnemonic and a fresh example sentence (Claude, fast tier; mocked offline),
 *  - flag it for a story placement (note tag `leech:story`, read by the story engine),
 *  - put it back into rotation with the new material attached.
 */
import { postJson } from "@/lib/client/api";
import { db, localWrite, type LocalCard } from "@/lib/local/db";
import type { BilingualLine } from "@/lib/schemas";
import { MAX_LEECH_WORDS, type LeechWord } from "@/lib/story/types";
import { LeechResponse } from "./api-schemas";
import type { StoredNote } from "./factory";

export const STORY_TAG = "leech:story";

export type LeechItem = { card: LocalCard; note: StoredNote };

export async function listLeeches(): Promise<LeechItem[]> {
  const cards = await db().cards.filter((c) => c.leech).toArray();
  const notes = await db().notes.bulkGet([...new Set(cards.map((c) => c.noteId))]);
  const byId = new Map(notes.filter(Boolean).map((n) => [n!.id, n as StoredNote]));
  return cards.flatMap((card) => (byId.get(card.noteId) ? [{ card, note: byId.get(card.noteId)! }] : []));
}

export async function fetchLeechKit(note: StoredNote): Promise<LeechResponse> {
  return postJson("/api/cards/leech", {
    zh: note.payload.zh.slice(0, 60),
    en: note.payload.en.slice(0, 200),
    pinyin: note.payload.pinyin?.slice(0, 80),
    kind: note.kind,
    knownSentence: note.payload.sentences[0]?.zh.slice(0, 200),
  }, LeechResponse);
}

/** Attach the mnemonic (as the usage note) and the fresh example to the note. */
export async function applyLeechKit(note: StoredNote, kit: { mnemonic: string; example: BilingualLine }): Promise<StoredNote> {
  const sentences = [kit.example, ...note.payload.sentences.filter((s) => s.zh !== kit.example.zh)].slice(0, 4);
  const next: StoredNote = { ...note, tags: [...new Set([...note.tags, "leech:rescued"])], payload: { ...note.payload, usageNote: `Mnemonic: ${kit.mnemonic}`, sentences } };
  await localWrite("notes", next);
  return next;
}

export async function flagForStory(note: StoredNote, on = true): Promise<StoredNote> {
  const tags = on ? [...new Set([...note.tags, STORY_TAG])] : note.tags.filter((t) => t !== STORY_TAG);
  const next = { ...note, tags };
  await localWrite("notes", next);
  return next;
}

/** Back into rotation: unsuspend; the leech flag stays so we can see if the rescue worked. */
export async function reviveLeech(card: LocalCard): Promise<void> {
  await localWrite("cards", { ...card, suspended: false, due: new Date().toISOString(), fsrs: { ...card.fsrs, due: new Date().toISOString() } });
}

/**
 * Leech words flagged for a story placement, for the next generated passage (most
 * recently flagged first is not tracked, so newest notes first). Words only: the
 * writer can weave a word into a scene, not a whole sentence card.
 */
export async function storyLeechWords(limit = MAX_LEECH_WORDS): Promise<LeechWord[]> {
  const notes = await db().notes.filter((n) => n.tags.includes(STORY_TAG) && n.lang === "zh").toArray();
  return notes
    .filter((n) => [...n.payload.zh].length <= 12 && n.kind !== "sentence")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((n) => ({ zh: n.payload.zh, en: n.payload.en.slice(0, 80) || undefined, example: n.payload.sentences.find((x) => x.zh.includes(n.payload.zh) && x.zh.length <= 120)?.zh }));
}
