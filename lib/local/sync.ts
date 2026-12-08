/**
 * Background sync: drains the local syncQueue to /api/sync in batches when online.
 * - Runs every 30 s, on reconnect ("online" event) and when the tab is hidden
 *   (so a review session closed mid-way still syncs).
 * - If the server says it's in local mode (no Supabase or not signed in) the queue
 *   is kept; it flushes later once Ivan signs in, so no review history is lost.
 * - Coalescing: ops carry full rows (upsert) or a delete, so for any one row only the
 *   last op matters and earlier ones are dropped. A Pleco import writes the same lexicon word several
 *   times (import, triage, prior from history); without this, ~23k ops would go up
 *   when only ~11k rows changed.
 */
import { db } from "./db";

const BATCH = 200; // rows per POST (keeps request bodies small on mobile data)
const WINDOW = 2000; // queued ops read per round, coalesced down to unique rows

type QueuedOp = { seq?: number; table: string; op: "upsert" | "delete"; row: Record<string, unknown> };

/**
 * Collapse ops to the latest op per (table, primary key), keeping queue order of the
 * survivors. `keyOf` returns the row's primary key; rows without one are kept as is.
 */
export function coalesceOps<T extends QueuedOp>(ops: T[], keyOf: (table: string, row: Record<string, unknown>) => unknown): T[] {
  const last = new Map<string, number>();
  ops.forEach((o, i) => {
    const k = keyOf(o.table, o.row);
    if (k !== undefined && k !== null) last.set(`${o.table}\u0000${String(k)}`, i);
  });
  return ops.filter((o, i) => {
    const k = keyOf(o.table, o.row);
    return k === undefined || k === null || last.get(`${o.table}\u0000${String(k)}`) === i;
  });
}

/** Primary key of a row, read from the Dexie schema (id, zh or key depending on table). */
function primaryKeyOf(table: string, row: Record<string, unknown>): unknown {
  const path = db().table(table).schema.primKey.keyPath;
  return typeof path === "string" ? row[path] : undefined;
}
let running = false;

export type SyncResult = { sent: number; mode: "synced" | "local" | "offline" | "error" };

export async function flushSyncQueue(): Promise<SyncResult> {
  if (running) return { sent: 0, mode: "synced" };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { sent: 0, mode: "offline" };
  running = true;
  let sent = 0;
  try {
    for (;;) {
      const chunk = await db().syncQueue.orderBy("seq").limit(WINDOW).toArray();
      if (chunk.length === 0) return { sent, mode: "synced" };
      const unique = coalesceOps(chunk, primaryKeyOf);
      // Send the unique rows in small batches; only after all succeed do we delete the
      // whole window (including the superseded duplicates), so a failure mid-way just
      // means some rows are re-sent next time (upserts are idempotent).
      for (let i = 0; i < unique.length; i += BATCH) {
        const batch = unique.slice(i, i + BATCH);
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ops: batch.map(({ table, op, row }) => ({ table, op, row })) }),
        });
        if (!res.ok) return { sent, mode: "error" };
        const body = (await res.json()) as { mode: "synced" | "local" };
        if (body.mode === "local") return { sent, mode: "local" };
        sent += batch.length;
      }
      await db().syncQueue.bulkDelete(chunk.map((b) => b.seq!));
    }
  } catch {
    return { sent, mode: "offline" };
  } finally {
    running = false;
  }
}

export async function pendingSyncCount(): Promise<number> {
  return db().syncQueue.count();
}

/** Starts the loop; returns a cleanup function for React effects. */
export function startSyncLoop(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const tick = () => void flushSyncQueue();
  const id = window.setInterval(tick, 30_000);
  const onVis = () => { if (document.visibilityState === "hidden") tick(); };
  window.addEventListener("online", tick);
  document.addEventListener("visibilitychange", onVis);
  const first = window.setTimeout(tick, 4000);
  return () => {
    window.clearInterval(id);
    window.clearTimeout(first);
    window.removeEventListener("online", tick);
    document.removeEventListener("visibilitychange", onVis);
  };
}
