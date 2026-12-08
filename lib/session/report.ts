/**
 * Ivan's lines for the session's Upgrade Report: everything he said in the story step
 * (speak beats, games, live scenes) plus the Chinese he typed or said on cards he got
 * wrong. Wrong card answers are worth reporting on because they're production he
 * attempted and missed: exactly where an upgrade sticks.
 */
import { db } from "@/lib/local/db";
import type { SessionPlan } from "@/lib/schemas";
import type { Turn } from "@/lib/story/types";

export type ReportTurn = { text: string; situation?: string };

const HAN = /\p{Script=Han}/u;

/** Pure: merge story turns and wrong-card answers, dedupe, keep the newest 40. */
export function reportTurns(storyTurns: Pick<Turn, "text" | "situation">[], wrongCards: { given: string; expected: string; en?: string }[]): ReportTurn[] {
  const out: ReportTurn[] = [];
  const seen = new Set<string>();
  const add = (t: ReportTurn) => {
    const k = t.text.trim();
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push({ text: k.slice(0, 500), situation: t.situation?.slice(0, 300) });
  };
  for (const t of storyTurns) add(t);
  for (const w of wrongCards) {
    if (!HAN.test(w.given) || w.given.trim() === w.expected.trim()) continue; // only Chinese he produced
    add({ text: w.given, situation: `Flashcard: the target was ${w.expected}${w.en ? ` (${w.en})` : ""}` });
  }
  return out.slice(-40);
}

/** Wrong card answers since the session started, with the card's target text. */
export async function wrongCardAnswers(plan: Pick<SessionPlan, "startedAt">): Promise<{ given: string; expected: string; en?: string }[]> {
  const d = db();
  const logs = (await d.reviewLogs.where("reviewedAt").aboveOrEqual(plan.startedAt).toArray()).filter((l) => l.rating === 1);
  const out: { given: string; expected: string; en?: string }[] = [];
  for (const l of logs) {
    const given = (l.answer as { given?: unknown } | undefined)?.given;
    if (typeof given !== "string" || !given.trim()) continue;
    const card = await d.cards.get(l.cardId);
    const note = card ? await d.notes.get(card.noteId) : undefined;
    if (note) out.push({ given, expected: note.payload.zh, en: note.payload.en });
  }
  return out;
}
