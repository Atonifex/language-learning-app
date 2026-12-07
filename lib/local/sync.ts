/**
 * Background sync: drains the local syncQueue to /api/sync in batches when online.
 * - Runs every 30 s, on reconnect ("online" event) and when the tab is hidden
 *   (so a review session closed mid-way still syncs).
 * - If the server says it's in local mode (no Supabase or not signed in) the queue
 *   is kept; it flushes later once Ivan signs in, so no review history is lost.
 */
import { db } from "./db";

const BATCH = 200;
let running = false;

export type SyncResult = { sent: number; mode: "synced" | "local" | "offline" | "error" };

export async function flushSyncQueue(): Promise<SyncResult> {
  if (running) return { sent: 0, mode: "synced" };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { sent: 0, mode: "offline" };
  running = true;
  let sent = 0;
  try {
    for (;;) {
      const batch = await db().syncQueue.orderBy("seq").limit(BATCH).toArray();
      if (batch.length === 0) return { sent, mode: "synced" };
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ops: batch.map(({ table, op, row }) => ({ table, op, row })) }),
      });
      if (!res.ok) return { sent, mode: "error" };
      const body = (await res.json()) as { mode: "synced" | "local" };
      if (body.mode === "local") return { sent, mode: "local" };
      await db().syncQueue.bulkDelete(batch.map((b) => b.seq!));
      sent += batch.length;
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
