/**
 * Persist the placement outcome (spec 6.1): the initial learner model, the speaking
 * sample as an attempt, its feedback items as the first error-log entries (source
 * "placement"), and the real words he ticked in the grid as known lexicon entries.
 * Read-aloud baseline attempts are saved as he records them (lib/accent/log.ts,
 * refs "accent:baseline:*"), so they are not repeated here.
 *
 * Called once, when he reaches the summary; the onboarding state records that it ran
 * so a resumed session never logs the same errors twice.
 */
import { db, localWrite, newId, type Attempt, type LexiconEntry } from "@/lib/local/db";
import { getLearnerModel, saveLearnerModel } from "@/lib/local/profile";
import { recordFeedback } from "@/lib/feedback/error-log";
import type { ErrorLogEntry, LearnerModel } from "@/lib/schemas";
import { buildLearnerModel, placementErrorItems, type PlacementResults } from "./learner-model";

/** Above this false-alarm rate his ticks aren't trustworthy enough to mark words known. */
export const MAX_FA_FOR_LEXICON = 0.25;

export type KnownWord = { zh: string; hsk: number; pinyin?: string; en?: string };

export async function savePlacementOutcome(r: PlacementResults, opts: { knownWords?: KnownWord[]; now?: Date } = {}): Promise<{ model: LearnerModel; logged: ErrorLogEntry[] }> {
  const now = opts.now ?? new Date();
  const model = await saveLearnerModel(buildLearnerModel(r, await getLearnerModel(), now));

  let logged: ErrorLogEntry[] = [];
  if (r.speaking) {
    const s = r.speaking;
    const attempt: Attempt = {
      id: newId("att"),
      context: "placement",
      prompt: s.prompt,
      responseText: s.transcript,
      transcript: s.via === "voice" ? s.transcript : undefined,
      scores: { ...s.estimate.skills },
      ref: "placement:speaking",
      createdAt: now.toISOString(),
    };
    await localWrite("attempts", attempt as unknown as Record<string, unknown>);
    logged = await recordFeedback(placementErrorItems(s), {
      level: "turn",
      data: { kind: "placement_speaking", ...s.estimate, turnItems: s.turnItems, praise: s.praise },
      attemptId: attempt.id,
      source: "placement",
      now,
    });
  }

  if (opts.knownWords?.length && r.grid && r.grid.falseAlarmRate <= MAX_FA_FOR_LEXICON) {
    // Never overwrite a word he already sorted (Pleco triage, cards, ignored).
    const existing = new Set(await db().lexicon.where("zh").anyOf(opts.knownWords.map((w) => w.zh)).primaryKeys());
    const rows: LexiconEntry[] = opts.knownWords.filter((w) => !existing.has(w.zh)).map((w) => ({
      zh: w.zh, hsk: w.hsk, pinyin: w.pinyin, en: w.en, status: "known", source: "placement", updatedAt: now.toISOString(),
    }));
    await localWrite("lexicon", rows);
  }
  return { model, logged };
}
