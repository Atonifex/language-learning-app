"use client";
/**
 * Lazily loads the HSK 3.0 list (~0.9 MB) and the fake-word bank only when the word
 * grid or the summary needs them, so the rest of onboarding opens instantly. Module
 * imports are cached by the bundler, so later calls are free.
 */
import { useEffect, useState } from "react";
import { buildPool, type WordPool } from "@/lib/placement/grid";
import type { FakeWordBank } from "@/lib/placement/fake-words";

export type HskWord = { zh: string; pinyin: string; hsk: number; en: string };
export type HskData = { pool: WordPool; fakes: FakeWordBank; byWord: Map<string, HskWord> };

let cache: Promise<HskData> | null = null;

export function loadHskData(): Promise<HskData> {
  cache ??= Promise.all([import("@/data/lexicon/hsk30.json"), import("@/lib/placement/fake-words.json")]).then(([h, f]) => {
    const list = h.default as HskWord[];
    return { pool: buildPool(list), fakes: f.default as FakeWordBank, byWord: new Map(list.map((w) => [w.zh, w])) };
  });
  return cache;
}

export function useHskData(): HskData | null {
  const [data, setData] = useState<HskData | null>(null);
  useEffect(() => {
    let alive = true;
    void loadHskData().then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, []);
  return data;
}
