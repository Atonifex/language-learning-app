/**
 * Warm-up queue with resume: the queue's card ids are saved in the step state when the
 * step starts, and on reopen we drop the cards already reviewed since then (their
 * review logs are the per-card record of progress, written by lib/srs/review on every
 * answer). So a reload lands on the next unreviewed card of the same queue.
 */
import { db } from "@/lib/local/db";
import type { StoredNote } from "@/lib/srs/factory";
import { buildReviewQueue, type SessionItem } from "@/lib/srs/queue";
import { interleave } from "@/lib/srs/select";

export type WarmupState = { cardIds: string[]; startedAt: string };

export async function startWarmup(minutes: number, now = new Date()): Promise<{ items: SessionItem[]; state: WarmupState }> {
  // Mixed types (no type filter): interleaving is part of the spec's warm-up.
  const items = await buildReviewQueue({ minutes, now });
  return { items, state: { cardIds: items.map((i) => i.card.id), startedAt: now.toISOString() } };
}

/** The saved queue minus the cards reviewed since the step started. */
export async function resumeWarmup(s: WarmupState): Promise<SessionItem[]> {
  const d = db();
  const reviewed = new Set((await d.reviewLogs.where("reviewedAt").aboveOrEqual(s.startedAt).toArray()).map((l) => l.cardId));
  const cards = (await d.cards.bulkGet(s.cardIds.filter((id) => !reviewed.has(id)))).filter((c) => !!c && !c.suspended);
  const notes = await d.notes.bulkGet([...new Set(cards.map((c) => c!.noteId))]);
  const byId = new Map(notes.filter(Boolean).map((n) => [n!.id, n as StoredNote]));
  return interleave(cards.flatMap((card) => (byId.get(card!.noteId) ? [{ card: card!, note: byId.get(card!.noteId)! }] : [])));
}

/** Cards reviewed since the step started, with first-try results (for the step result). */
export async function warmupResult(s: WarmupState): Promise<{ reviewed: number; correct: number }> {
  const logs = (await db().reviewLogs.where("reviewedAt").aboveOrEqual(s.startedAt).toArray()).sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  const first = new Map<string, number>();
  for (const l of logs) if (!first.has(l.cardId)) first.set(l.cardId, l.rating);
  return { reviewed: first.size, correct: [...first.values()].filter((r) => r > 1).length };
}
