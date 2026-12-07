/**
 * Server-side dictionary lookups. Loads data/lexicon/cedict-lite.json lazily on first
 * use (built by scripts/build-lexicon.ts). Until that file exists, falls back to
 * pinyin only so tap-to-define still shows something useful.
 */
import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { toPinyin } from "@/lib/zh/text";

type Entry = { p: string; e: string; h?: number; t?: string };
let dict: Record<string, Entry> | null = null;

async function load(): Promise<Record<string, Entry>> {
  if (dict) return dict;
  try {
    const raw = await fs.readFile(path.join(process.cwd(), "data", "lexicon", "cedict-lite.json"), "utf8");
    dict = JSON.parse(raw) as Record<string, Entry>;
  } catch {
    dict = {};
  }
  return dict;
}

export async function defineWord(word: string): Promise<{ zh: string; pinyin?: string; en?: string; hsk?: number; traditional?: string } | null> {
  const d = await load();
  const e = d[word];
  if (e) return { zh: word, pinyin: e.p, en: e.e, hsk: e.h, traditional: e.t };
  return { zh: word, pinyin: toPinyin(word) };
}
