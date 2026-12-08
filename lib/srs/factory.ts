/**
 * Card factory: turns things worth learning into notes, and notes into cards.
 *
 * One note (a word, sentence, pattern…) fans out into several cards, one per card
 * type that makes sense for it (Anki's note/card split). Every entry point dedupes by
 * the note's `dedupeKey`, so a word starred in a story, imported from Pleco and
 * flagged in an Upgrade Report is still one note: new information (extra example
 * sentences, tags) is merged into it instead (spec: "Dedupe always. Ivan never has to
 * write a card").
 *
 * Used by: Pleco triage (lib/pleco), Upgrade Reports, starred words (tap-to-define)
 * and the error log, all through `createNotesFromItems`.
 */
import { BilingualLine, type CardType, type Note, type NoteKind, type NotePayload, type NoteSource, type Register } from "@/lib/schemas";
import { db, localWrite, newId, type LexiconEntry, type LocalCard } from "@/lib/local/db";
import { normalizeZh, segment } from "@/lib/zh/text";
import { newState } from "./fsrs";

export type StoredNote = Note & { dedupeKey: string };

/** Loose input accepted from any feature; the factory fills in the rest. */
export type NoteItem = {
  kind: NoteKind;
  zh: string;
  en: string;
  pinyin?: string;
  traditional?: string;
  literal?: string;
  usageNote?: string;
  register?: Register;
  sentences?: BilingualLine[];
  patternId?: string;
  registerPair?: { textbook: string; casual: string };
  fastSpeech?: { careful: string; natural: string };
  hsk?: number;
  tags?: string[];
  sourceRef?: string;
  lang?: "zh" | "es";
};

/**
 * Identity of a note. Words, chunks and sentences are identified by their normalised
 * text (so "你好！" and "你好" are one note); patterns by pattern id; fast-speech by the
 * careful form.
 */
export function dedupeKey(n: Pick<NoteItem, "kind" | "zh" | "patternId" | "fastSpeech" | "lang">): string {
  const lang = n.lang ?? "zh";
  if (n.kind === "pattern" && n.patternId) return `${lang}:pattern:${n.patternId}`;
  if (n.kind === "fast_speech") return `${lang}:fs:${normalizeZh(n.fastSpeech?.careful ?? n.zh)}`;
  return `${lang}:${normalizeZh(n.zh).toLowerCase()}`;
}

/** Han-only length, used to decide whether tone cards make sense. */
function hanLength(s: string): number {
  return [...s].filter((c) => /\p{Script=Han}/u.test(c)).length;
}

/** A sentence usable for a cloze card must actually contain the target word. */
export function clozeSentence(p: Pick<NotePayload, "zh" | "sentences">): BilingualLine | undefined {
  return p.sentences.find((s) => s.zh.includes(p.zh) && s.zh !== p.zh);
}

/** Fixed pieces of a pattern: "既然…就…" → ["既然", "就"]. */
export function patternPieces(pattern: string): string[] {
  return pattern.split(/[…．.~～\s]+/).map((x) => x.trim()).filter(Boolean);
}

/**
 * What a cloze card blanks out, per note kind:
 *  - word/chunk/register: the item itself inside an example sentence,
 *  - pattern: its first fixed piece (既然) inside an example that uses the pattern,
 *  - sentence: its longest word (the content word carries the meaning).
 */
export function clozeFor(note: Pick<Note, "kind" | "payload">): { sentence: BilingualLine; answer: string } | undefined {
  const p = note.payload;
  if (note.kind === "sentence") {
    const best = segment(p.zh).filter((x) => x.isWord).map((x) => x.text).sort((a, b) => b.length - a.length)[0];
    return best && best.length >= 2 ? { sentence: { zh: p.zh, en: p.en, pinyin: p.pinyin }, answer: best } : undefined;
  }
  if (note.kind === "pattern") {
    const pieces = patternPieces(p.zh);
    const first = pieces[0];
    const s = first ? p.sentences.find((x) => pieces.every((piece) => x.zh.includes(piece))) : undefined;
    return s && first ? { sentence: s, answer: first } : undefined;
  }
  const s = clozeSentence(p);
  return s ? { sentence: s, answer: p.zh } : undefined;
}

/**
 * Which card types a note gets. Comprehension types come first; production types
 * (Say It, Pattern, Register) are added where the note has what they need. We keep
 * Pleco words light (recognition, listening, cloze, tone) because there are many of
 * them; sentences and patterns get the production cards that drive output.
 */
export function cardTypesFor(note: Pick<Note, "kind" | "payload">): CardType[] {
  const p = note.payload;
  const types: CardType[] = [];
  switch (note.kind) {
    case "word":
      types.push("recognition", "listening");
      if (clozeFor(note)) types.push("cloze");
      if (hanLength(p.zh) === 2) types.push("tone"); // two-syllable tone pairs are the classic drill
      break;
    case "chunk":
      types.push("recognition", "listening", "say_it");
      break;
    case "sentence":
      types.push("listening", "say_it");
      if (hanLength(p.zh) <= 30 && clozeFor(note)) types.push("cloze");
      break;
    case "pattern":
      types.push("pattern");
      if (clozeFor(note)) types.push("cloze");
      if (p.sentences.length > 0) types.push("say_it");
      break;
    case "fast_speech":
      types.push("fast_speech", "listening");
      break;
    case "register":
      types.push("register", "recognition");
      break;
  }
  return types;
}

/** Deterministic card id, so re-running the factory never duplicates cards. */
export function cardId(noteId: string, type: CardType): string {
  return `${noteId}:${type}`;
}

export function buildCards(note: Pick<Note, "id" | "kind" | "payload">, now: Date = new Date()): LocalCard[] {
  return cardTypesFor(note).map((cardType) => {
    const fsrs = newState(now);
    return { id: cardId(note.id, cardType), noteId: note.id, cardType, fsrs, due: fsrs.due, suspended: false, leech: false, createdAt: now.toISOString() };
  });
}

export function noteFromItem(item: NoteItem, source: NoteSource, now: Date = new Date()): StoredNote {
  const payload: NotePayload = {
    zh: item.zh.trim(),
    en: item.en.trim(),
    traditional: item.traditional,
    pinyin: item.pinyin,
    literal: item.literal,
    usageNote: item.usageNote,
    register: item.register,
    sentences: (item.sentences ?? []).slice(0, 4),
    patternId: item.patternId,
    registerPair: item.registerPair,
    fastSpeech: item.fastSpeech,
  };
  return {
    id: newId("n"),
    lang: item.lang ?? "zh",
    kind: item.kind,
    payload,
    source,
    sourceRef: item.sourceRef,
    tags: [...new Set(item.tags ?? [])],
    hsk: item.hsk && item.hsk >= 1 && item.hsk <= 7 ? item.hsk : undefined,
    createdAt: now.toISOString(),
    dedupeKey: dedupeKey(item),
  };
}

/** Merge new info into an existing note; returns null if nothing changed. */
export function mergeNote(existing: StoredNote, item: NoteItem): StoredNote | null {
  const have = new Set(existing.payload.sentences.map((s) => normalizeZh(s.zh)));
  const extra = (item.sentences ?? []).filter((s) => !have.has(normalizeZh(s.zh)));
  const tags = [...new Set([...existing.tags, ...(item.tags ?? [])])];
  const fill = {
    pinyin: existing.payload.pinyin ?? item.pinyin,
    usageNote: existing.payload.usageNote ?? item.usageNote,
    literal: existing.payload.literal ?? item.literal,
    traditional: existing.payload.traditional ?? item.traditional,
  };
  const changed = extra.length > 0 || tags.length !== existing.tags.length || Object.entries(fill).some(([k, v]) => v !== existing.payload[k as keyof NotePayload]);
  if (!changed) return null;
  return { ...existing, tags, payload: { ...existing.payload, ...fill, sentences: [...existing.payload.sentences, ...extra].slice(0, 4) } };
}

export type CreateResult = { created: StoredNote[]; merged: StoredNote[]; skipped: number; cards: number };

/**
 * The automatic card creation API (spec 6.3). Dedupes against existing notes and
 * within the batch, merges new sentences into existing notes, and creates the cards.
 */
export async function createNotesFromItems(items: NoteItem[], source: NoteSource, now: Date = new Date()): Promise<CreateResult> {
  const d = db();
  const created: StoredNote[] = [];
  const merged: StoredNote[] = [];
  let skipped = 0;
  const batch = new Map<string, StoredNote>();
  const valid = items.filter((i) => i.zh.trim() && i.en.trim());
  skipped += items.length - valid.length;
  const keys = [...new Set(valid.map(dedupeKey))];
  const existing = new Map((await d.notes.where("dedupeKey").anyOf(keys).toArray()).map((n) => [n.dedupeKey, n as StoredNote]));

  for (const item of valid) {
    const key = dedupeKey(item);
    const prior = batch.get(key) ?? existing.get(key);
    if (prior) {
      const m = mergeNote(prior, item);
      if (m) {
        if (batch.has(key)) { batch.set(key, m); const i = created.findIndex((n) => n.dedupeKey === key); if (i >= 0) created[i] = m; }
        else { existing.set(key, m); merged.push(m); }
      } else skipped++;
      continue;
    }
    const note = noteFromItem(item, source, now);
    batch.set(key, note);
    created.push(note);
  }

  const toWrite = [...created, ...dedupeById(merged)];
  await localWrite("notes", toWrite);
  // Cards: new notes get their full set; merged notes may gain a card type (e.g. a
  // cloze once a sentence arrives). ensureCards only adds what's missing.
  let cards = 0;
  for (const n of toWrite) cards += await ensureCards(n, now);
  return { created, merged: dedupeById(merged), skipped, cards };
}

function dedupeById(list: StoredNote[]): StoredNote[] {
  return [...new Map(list.map((n) => [n.id, n])).values()];
}

/** Add any card types the note should have but doesn't (idempotent). Returns how many were added. */
export async function ensureCards(note: Pick<Note, "id" | "kind" | "payload">, now: Date = new Date()): Promise<number> {
  const have = new Set((await db().cards.where("noteId").equals(note.id).toArray()).map((c) => c.cardType));
  const missing = buildCards(note, now).filter((c) => !have.has(c.cardType));
  if (missing.length) await localWrite("cards", missing);
  return missing.length;
}

/** Starred lexicon words (tap-to-define ⭐) that don't have a note yet → notes + cards. */
export async function notesFromStarred(): Promise<CreateResult> {
  const starred = await db().lexicon.where("tags").equals("starred").toArray();
  const items: NoteItem[] = starred.filter((e) => e.en).map((e: LexiconEntry) => ({
    kind: "word", zh: e.zh, en: e.en ?? "", pinyin: e.pinyin, traditional: e.traditional, hsk: e.hsk, tags: ["starred"], sourceRef: e.source,
  }));
  const res = await createNotesFromItems(items, "story");
  // Clear the star so the same word isn't re-processed every time (the note now exists).
  if (starred.length) {
    await localWrite("lexicon", starred.map((e) => ({ ...e, tags: (e.tags ?? []).filter((t) => t !== "starred").concat("carded"), updatedAt: new Date().toISOString() })));
  }
  return res;
}

/** Validate sentences coming from AI or content before they enter a note. */
export function cleanSentences(raw: unknown[]): BilingualLine[] {
  return raw.map((s) => BilingualLine.safeParse(s)).filter((r) => r.success).map((r) => r.data);
}
