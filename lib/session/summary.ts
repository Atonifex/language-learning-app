/**
 * End-of-session summary (spec 6.2 end screen): "what got better today", made concrete
 * from data rather than cheerleading (design principle 1: never "Good job!" without the
 * why), plus the sentence to try on his partner tonight.
 *
 * `computeBetter` and `pickPartnerSentence` are pure and unit-tested; `loadBetter`
 * gathers their inputs from IndexedDB for one session's time window.
 */
import { db } from "@/lib/local/db";
import { getLearnerModel } from "@/lib/local/profile";
import { statusEvents, type StatusEvent } from "@/lib/feedback/error-log";
import type { ErrorLogEntry, ReviewLog, SessionPlan, UpgradeReport } from "@/lib/schemas";
import { normalizeZh } from "@/lib/zh/text";

export type Improvement = { key: string; to: "improving" | "fixed"; example: string; correction?: string };

export type Better = {
  /** Error-log entries that moved to improving or fixed during the session. */
  improved: Improvement[];
  cards: { reviewed: number; firstTryCorrect: number; accuracy: number; missed: number };
  /** Structures used in today's reports that he had never used before. */
  newStructures: string[];
  /** Accent micro-drill: clean takes out of the items he recorded (`scored`), of `total` items. */
  drill?: { clean: number; scored: number; total: number; title: string };
};

export type BetterInput = {
  startedAt: string;
  endedAt?: string;
  events: StatusEvent[];
  errorLog: Pick<ErrorLogEntry, "key" | "example" | "correction" | "status">[];
  reviewLogs: Pick<ReviewLog, "cardId" | "rating" | "reviewedAt">[];
  /** structuresUsed of each Upgrade Report shown during the session. */
  structuresToday: string[][];
  /** Everything he'd used before (earlier reports + the learner model). */
  structuresBefore: string[];
  drill?: Better["drill"];
};

const RANK = { improving: 1, fixed: 2 } as const;

export function computeBetter(i: BetterInput): Better {
  const end = i.endedAt ?? "￿";
  const inWindow = (at: string) => at >= i.startedAt && at <= end;

  // Status moves during the session; keep the best move per key ("fixed" beats "improving").
  const best = new Map<string, "improving" | "fixed">();
  for (const e of i.events) {
    if (!inWindow(e.at) || (e.to !== "improving" && e.to !== "fixed")) continue;
    const prev = best.get(e.key);
    if (!prev || RANK[e.to] > RANK[prev]) best.set(e.key, e.to);
  }
  const byKey = new Map(i.errorLog.map((e) => [e.key, e]));
  const improved: Improvement[] = [];
  for (const [key, to] of best) {
    const row = byKey.get(key);
    // If it went back to active later in the session, it didn't really get better today.
    if (!row || row.status === "active") continue;
    improved.push({ key, to, example: row.example, correction: row.correction });
  }
  improved.sort((a, b) => RANK[b.to] - RANK[a.to] || a.key.localeCompare(b.key));

  // Cards: accuracy on the FIRST try per card (same-session relearning repeats would inflate it).
  const first = new Map<string, number>();
  for (const l of [...i.reviewLogs].filter((l) => inWindow(l.reviewedAt)).sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))) {
    if (!first.has(l.cardId)) first.set(l.cardId, l.rating);
  }
  const reviewed = first.size;
  const firstTryCorrect = [...first.values()].filter((r) => r > 1).length;

  const before = new Set(i.structuresBefore);
  const newStructures = [...new Set(i.structuresToday.flat())].filter((s) => !before.has(s));

  return {
    improved,
    cards: { reviewed, firstTryCorrect, accuracy: reviewed ? firstTryCorrect / reviewed : 0, missed: reviewed - firstTryCorrect },
    newStructures,
    drill: i.drill,
  };
}

/** One short line for the Narrator's next "last time…" (≤ 140 chars, data, not praise). */
export function highlightOf(b: Better, labels: (id: string) => string = (x) => x): { highlight?: string; struggled?: string } {
  const fixed = b.improved.find((x) => x.to === "fixed") ?? b.improved[0];
  const highlight = b.newStructures[0]
    ? `used ${labels(b.newStructures[0])} for the first time`
    : fixed
      ? `${fixed.correction ?? fixed.example} is now ${fixed.to}`
      : b.cards.reviewed
        ? `${b.cards.reviewed} cards at ${Math.round(b.cards.accuracy * 100)}% first try`
        : undefined;
  const struggled = b.cards.missed > 0 ? `${b.cards.missed} card${b.cards.missed > 1 ? "s" : ""} slipped` : undefined;
  return { highlight: highlight?.slice(0, 140), struggled: struggled?.slice(0, 140) };
}

export type PartnerLine = { zh: string; en?: string; source: "upgrade" | "speak" | "story" };

/**
 * The sentence to try on his partner tonight: his own idea, upgraded, beats a line
 * from the story; a story line he said himself beats one a character said.
 */
export function pickPartnerSentence(report: Pick<UpgradeReport, "priorities"> | null | undefined, storyLines: PartnerLine[]): PartnerLine | null {
  // The upgrade must actually differ from what he said ("correct as is" isn't news).
  for (const p of report?.priorities ?? []) {
    const said = normalizeZh(p.said);
    const up = [p.natural, p.advanced].find((t): t is string => !!t && t.length >= 4 && normalizeZh(t) !== said);
    if (up) return { zh: up, source: "upgrade" };
  }
  return storyLines.find((l) => l.source === "speak") ?? storyLines.find((l) => l.zh.length >= 4) ?? null;
}

// ---- loader ----------------------------------------------------------------------

function structuresOf(data: unknown): string[] {
  const used = (data as { structuresUsed?: unknown } | null)?.structuresUsed;
  return Array.isArray(used) ? used.filter((s): s is string => typeof s === "string") : [];
}

export async function loadBetter(plan: Pick<SessionPlan, "startedAt" | "endedAt">, drill?: Better["drill"]): Promise<Better> {
  const d = db();
  const [events, errorLog, reviewLogs, reports, learner] = await Promise.all([
    statusEvents(),
    d.errorLog.toArray(),
    d.reviewLogs.where("reviewedAt").aboveOrEqual(plan.startedAt).toArray(),
    d.feedback.filter((f) => f.level === "report").toArray(),
    getLearnerModel(),
  ]);
  const today = reports.filter((r) => r.shownAt >= plan.startedAt).map((r) => structuresOf(r.data));
  const before = [...reports.filter((r) => r.shownAt < plan.startedAt).flatMap((r) => structuresOf(r.data)), ...learner.structuresUsed];
  return computeBetter({ startedAt: plan.startedAt, endedAt: plan.endedAt, events, errorLog, reviewLogs, structuresToday: today, structuresBefore: before, drill });
}
