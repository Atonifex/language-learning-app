/**
 * Data export (spec 6.11 Settings): Ivan's data belongs to him.
 *  - JSON: every IndexedDB table in one file (audio blobs are listed by key and size
 *    but not embedded, so the file stays small enough to open and email).
 *  - CSV: notes and review logs, the two tables worth opening in a spreadsheet or
 *    feeding to an FSRS optimizer on a laptop.
 * CSV follows RFC 4180 (quote fields containing comma, quote or newline; double the
 * quotes) and starts with a UTF-8 BOM so Excel shows Chinese correctly.
 */
import type { Note, ReviewLog } from "@/lib/schemas";
import { db, type PrimerDB } from "@/lib/local/db";

export const EXPORT_VERSION = 1;

export type ExportBundle = {
  app: "primer";
  version: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
  notes: string[];
};

/** Read every table. Blobs are replaced with their size so the JSON stays portable. */
export async function exportAllJson(d: PrimerDB = db(), now = new Date()): Promise<ExportBundle> {
  const tables: Record<string, unknown[]> = {};
  for (const t of d.tables) {
    const rows = await t.toArray();
    tables[t.name] = t.name === "audio"
      ? (rows as { key: string; blob?: Blob; mime?: string; createdAt?: string }[]).map((r) => ({ key: r.key, mime: r.mime, createdAt: r.createdAt, bytes: r.blob?.size ?? 0 }))
      : rows;
  }
  return {
    app: "primer",
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    tables,
    notes: ["Audio clips are listed by key and size only; the audio itself stays on the phone (and in Supabase Storage when signed in)."],
  };
}

/** Escape one CSV field per RFC 4180. */
export function csvField(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text with a header row, CRLF line endings and a BOM. */
export function toCsv<T>(rows: T[], columns: { header: string; get: (r: T) => unknown }[]): string {
  const lines = [columns.map((c) => csvField(c.header)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvField(c.get(r))).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function notesCsv(notes: Note[]): string {
  return toCsv(notes, [
    { header: "id", get: (n) => n.id },
    { header: "lang", get: (n) => n.lang },
    { header: "kind", get: (n) => n.kind },
    { header: "zh", get: (n) => n.payload.zh },
    { header: "pinyin", get: (n) => n.payload.pinyin },
    { header: "en", get: (n) => n.payload.en },
    { header: "pattern_id", get: (n) => n.payload.patternId },
    { header: "source", get: (n) => n.source },
    { header: "source_ref", get: (n) => n.sourceRef },
    { header: "hsk", get: (n) => n.hsk },
    { header: "tags", get: (n) => n.tags.join(" ") },
    { header: "created_at", get: (n) => n.createdAt },
  ]);
}

/**
 * Review logs in the column layout FSRS optimizers expect (card id, review time,
 * rating 1-4, state, elapsed days), plus our response time and the after-state.
 */
export function reviewLogsCsv(logs: ReviewLog[]): string {
  const sorted = [...logs].sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  return toCsv(sorted, [
    { header: "review_id", get: (l) => l.id },
    { header: "card_id", get: (l) => l.cardId },
    { header: "review_time", get: (l) => l.reviewedAt },
    { header: "review_rating", get: (l) => l.rating },
    { header: "suggested_rating", get: (l) => l.suggestedRating },
    { header: "response_ms", get: (l) => l.responseMs },
    { header: "state_before", get: (l) => l.before.state },
    { header: "elapsed_days", get: (l) => l.before.elapsed_days },
    { header: "stability_after", get: (l) => l.after.stability },
    { header: "difficulty_after", get: (l) => l.after.difficulty },
    { header: "due_after", get: (l) => l.after.due },
  ]);
}

/** File name with the date, e.g. primer-notes-2026-12-07.csv */
export function exportFileName(kind: "all" | "notes" | "reviews", ext: "json" | "csv", now = new Date()): string {
  return `primer-${kind}-${now.toISOString().slice(0, 10)}.${ext}`;
}

/** Browser download of a text file (Settings buttons). */
export function downloadText(name: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
