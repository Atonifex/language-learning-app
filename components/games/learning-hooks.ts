/**
 * Where game results go after the result card (spec 6.5: "writes results to FSRS and
 * the error log"). One place, so every game and the story player behave the same:
 *  - each missed item becomes a note + cards via the card factory (deduped there),
 *  - recognition misses (tones, kinship terms, slang…) are logged in the error log so
 *    the app can see whether the fix sticks. Misses that came from the Feedback Engine
 *    (speaking games) are skipped here because the engine logs its own items.
 *
 * Best effort: learning bookkeeping must never break or block a game.
 */
import type { FeedbackCategory, FeedbackItem, GameId } from "@/lib/schemas";
import { createNotesFromItems, type NoteItem } from "@/lib/srs/factory";
import { recordFeedback } from "@/lib/feedback/error-log";
import { hasHan } from "@/lib/zh/text";
import { ERR_TAG } from "@/lib/feedback/card-success";
import { errorSignature } from "@/lib/feedback/signature";
import { recordSpokenLine } from "@/lib/progress/practice";
import type { GameResult, MissedItem } from "./kit";

const CATEGORY: Partial<Record<GameId, FeedbackCategory>> = {
  tone_sniper: "tone", accent_listening: "comprehension", speed_decoder: "comprehension", gist_grab: "comprehension",
  directions_dash: "comprehension", phone_call: "comprehension", family_tree: "word_choice", forms_of_address: "register",
  slang_decode: "word_choice", say_it_like_a_local: "register", chengyu_duel: "word_choice", menu_rush: "comprehension",
  sentence_forge: "grammar",
};

function noteFor(m: MissedItem, game: GameId): NoteItem | null {
  const zh = (m.answer ?? m.zh).trim();
  if (!zh || !hasHan(zh)) return null;
  const isSentence = [...zh].length > 8;
  // Tag the error-log key of this miss, so getting the card right later counts as a
  // correct use (lib/feedback/card-success.ts).
  const fb = feedbackFor(m, game);
  const tags = ["game", game, ...(fb ? [`${ERR_TAG}${errorSignature(fb)}`] : [])];
  return { kind: isSentence ? "sentence" : "word", zh, en: m.en ?? m.why ?? "", pinyin: m.pinyin, tags, sourceRef: `game:${game}` };
}

function feedbackFor(m: MissedItem, game: GameId): FeedbackItem | null {
  const category = CATEGORY[game];
  if (!category || m.fromEngine) return null;
  const answer = m.answer ?? m.zh;
  return {
    category, severity: 2, original: m.given ?? m.zh, corrected: answer, natural: answer,
    explanation_en: (m.why ?? `Missed in ${game.replace(/_/g, " ")}.`).split(/\s+/).slice(0, 25).join(" "),
    confidence: 0.9, acceptable_variants: [],
  };
}

/** Called once per finished game (from finish() in kit.tsx). */
export async function recordGameOutcome(r: GameResult): Promise<void> {
  try {
    // Speaking games (Upgrade It, Sentence Forge, Timed Talk…): each line is an attempt,
    // and in a passed game its correct structures count toward fixes (drill successes).
    for (const t of (r.turns ?? []).slice(0, 12)) {
      if (hasHan(t)) await recordSpokenLine({ context: "game", prompt: r.game.replace(/_/g, " "), text: t, accepted: r.passed, ref: `game:${r.game}` });
    }
    const notes = r.missed.map((m) => noteFor(m, r.game)).filter((n): n is NoteItem => n !== null);
    if (notes.length) await createNotesFromItems(notes.slice(0, 8), "story");
    const items = r.missed.map((m) => feedbackFor(m, r.game)).filter((f): f is FeedbackItem => f !== null);
    if (items.length) await recordFeedback(items, { level: "micro", data: { game: r.game, score: r.score, correct: r.correct, total: r.total } });
  } catch {
    // never let bookkeeping break the game
  }
}
