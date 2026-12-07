/**
 * Local-first database (IndexedDB via Dexie). The UI reads and writes here first, so
 * the app opens instantly, works offline (subway, plane) and runs with no Supabase
 * at all. Writes made through `localWrite` are also queued in `syncQueue`, and
 * lib/local/sync.ts pushes them to Supabase when signed in and online.
 *
 * Why Dexie instead of raw IndexedDB: typed tables, compound indexes, and
 * transactions with a small API. Why local-first: spec principle 4 (open in under
 * 2 seconds, survive interruption) is much easier when the source of truth for the
 * current session lives on the phone.
 */
import Dexie, { type EntityTable } from "dexie";
import type { Card, ErrorLogEntry, LearnerModel, NewsItem, Note, Profile, ReviewLog, SessionPlan } from "@/lib/schemas";

/** One entry in the learner's lexicon: Pleco import, triage decisions and known words. */
export type LexiconEntry = {
  zh: string; // simplified headword (primary key)
  traditional?: string;
  pinyin?: string;
  en?: string; // short gloss
  hsk?: number; // 1-7 (7 = HSK 7-9)
  status: "known" | "learning" | "later" | "triage" | "ignored" | "unseen";
  source: "pleco" | "placement" | "story" | "news" | "curriculum" | "manual";
  categories?: string[]; // original Pleco categories
  plecoHistory?: { reviewed: number; correct: number; incorrect: number; lastReviewed?: string };
  tags?: string[];
  updatedAt: string;
};

export type Attempt = {
  id: string;
  context: "card" | "scene" | "drill" | "news" | "free_talk" | "placement" | "game" | "partner";
  prompt: string;
  responseText: string;
  transcript?: string;
  audioKey?: string;
  scores?: Record<string, number>;
  ref?: string; // card id, beat id, drill id…
  createdAt: string;
};

export type StoredFeedback = {
  id: string;
  attemptId?: string;
  level: "micro" | "turn" | "pronunciation" | "report" | "weekly";
  data: unknown; // TurnFeedback | PronunciationResult | UpgradeReport | WeeklyReport
  shownAt: string;
  actedOn?: boolean;
};

export type StoryRun = {
  id: string;
  storySlug: string;
  chapterId: string;
  beatIndex: number;
  choices: Record<string, string>; // beatId → optionId
  flags: Record<string, boolean | string | number>;
  meters: Record<string, number>; // characterId → 0..100
  generated: Record<string, unknown>; // beatId → generated content cache
  completedChapters: string[];
  outcome?: string;
  startedAt: string;
  updatedAt: string;
};

export type CharacterMemory = {
  id: string; // `${storySlug}:${characterId}` (or `companion:${id}`)
  characterId: string;
  storySlug: string;
  facts: { fact: string; category: string; learnedAt: string }[];
  relationship: { level: number; mood: string; interactions: number };
  learnerInsights: string[];
  updatedAt: string;
};

export type LifeHook = { id: string; event: string; date: string; status: "planned" | "rehearsed" | "debriefed"; chapter?: unknown; createdAt: string };
export type PartnerRecording = { id: string; sentence: string; audioKey: string; recordedBy: string; notes?: string; createdAt: string };
export type AudioBlob = { key: string; blob: Blob; mime: string; createdAt: string };
export type KV = { key: string; value: unknown };
export type SyncOp = { seq?: number; table: string; op: "upsert" | "delete"; row: Record<string, unknown>; createdAt: string };

/** Cards carry a denormalised `due` so "what's due now" is a single index range query. */
export type LocalCard = Card & { due: string };

export class PrimerDB extends Dexie {
  profile!: EntityTable<Profile & { key: "me" }, "key">;
  learner!: EntityTable<LearnerModel & { key: "me" }, "key">;
  lexicon!: EntityTable<LexiconEntry, "zh">;
  notes!: EntityTable<Note & { dedupeKey: string }, "id">;
  cards!: EntityTable<LocalCard, "id">;
  reviewLogs!: EntityTable<ReviewLog, "id">;
  attempts!: EntityTable<Attempt, "id">;
  feedback!: EntityTable<StoredFeedback, "id">;
  errorLog!: EntityTable<ErrorLogEntry, "id">;
  sessions!: EntityTable<SessionPlan, "id">;
  storyRuns!: EntityTable<StoryRun, "id">;
  characterMemory!: EntityTable<CharacterMemory, "id">;
  news!: EntityTable<NewsItem, "id">;
  lifeHooks!: EntityTable<LifeHook, "id">;
  partnerRecordings!: EntityTable<PartnerRecording, "id">;
  audio!: EntityTable<AudioBlob, "key">;
  kv!: EntityTable<KV, "key">;
  syncQueue!: EntityTable<SyncOp, "seq">;

  constructor(name = "primer") {
    super(name);
    this.version(1).stores({
      profile: "key",
      learner: "key",
      lexicon: "zh, status, hsk, source, *tags",
      notes: "id, &dedupeKey, lang, kind, source, hsk, createdAt",
      cards: "id, noteId, cardType, due, suspended, leech",
      reviewLogs: "id, cardId, reviewedAt",
      attempts: "id, context, createdAt",
      feedback: "id, attemptId, level, shownAt",
      errorLog: "id, &key, status, lastSeen",
      sessions: "id, date, startedAt",
      storyRuns: "id, storySlug, updatedAt",
      characterMemory: "id, storySlug, characterId",
      news: "id, publishedAt, topic",
      lifeHooks: "id, date, status",
      partnerRecordings: "id, createdAt",
      audio: "key, createdAt",
      kv: "key",
      syncQueue: "++seq, table, createdAt",
    });
  }
}

let instance: PrimerDB | null = null;

/** Lazily open the DB (IndexedDB only exists in the browser or under fake-indexeddb in tests). */
export function db(): PrimerDB {
  instance ??= new PrimerDB();
  return instance;
}

/** Tests use a fresh, uniquely named DB per suite. */
export function _useTestDb(name: string): PrimerDB {
  instance = new PrimerDB(name);
  return instance;
}

/** Tables that sync to Supabase, mapped to their server table names. */
export const SYNCED_TABLES = {
  notes: "notes",
  cards: "cards",
  reviewLogs: "review_logs",
  attempts: "attempts",
  feedback: "feedback",
  errorLog: "error_log",
  sessions: "sessions",
  storyRuns: "story_runs",
  characterMemory: "character_memory",
  lifeHooks: "life_hooks",
  profile: "profiles",
  learner: "learner_model",
  lexicon: "lexicon_user",
} as const;
export type SyncedTable = keyof typeof SYNCED_TABLES;

/**
 * Write rows locally and queue them for sync in one transaction, so the queue can
 * never miss a local change (or vice versa) if the tab is killed mid-write.
 */
export async function localWrite<T extends Record<string, unknown>>(table: SyncedTable, rows: T | T[]): Promise<void> {
  const list = Array.isArray(rows) ? rows : [rows];
  if (list.length === 0) return;
  const d = db();
  // Dexie's table typing is per-table; this generic helper accepts any synced table.
  const t = d.table(table);
  await d.transaction("rw", [t, d.syncQueue], async () => {
    await t.bulkPut(list);
    const now = new Date().toISOString();
    await d.syncQueue.bulkAdd(list.map((row) => ({ table, op: "upsert" as const, row, createdAt: now })));
  });
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const row = await db().kv.get(key);
  return row ? (row.value as T) : fallback;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  await db().kv.put({ key, value });
}

/** Stable id generator that works in browsers, Node 22 and tests. */
export function newId(prefix = ""): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${id}` : id;
}
