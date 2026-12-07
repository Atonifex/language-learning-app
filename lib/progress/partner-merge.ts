/**
 * Partner ratings → the learner's local error log (spec 6.10: "her ratings enter the
 * error log with high confidence"). The checklist is the menu the partner picks the
 * 3 most foreign-sounding things from; each key matches the error-log key the
 * Feedback Engine and Accent Lab use for that sound, so a partner flag and an engine
 * flag land on the same entry and drills target it.
 *
 * Merge is idempotent: merged rating ids are remembered in kv, so pulling the same
 * ratings twice never double-counts.
 */
import type { ErrorLogEntry, FeedbackCategory } from "@/lib/schemas";
import { db, kvGet, kvSet, localWrite, newId } from "@/lib/local/db";

export const ACCENT_CHECKLIST = [
  { key: "half_third", label: "Third tones (half-third before other tones)", zh: "半三声", errorType: "tone" },
  { key: "neutral_tone", label: "Neutral tones too heavy", zh: "轻声", errorType: "tone" },
  { key: "tones_general", label: "Tones in general", zh: "声调", errorType: "tone" },
  { key: "n_ng", label: "-n vs -ng endings", zh: "前后鼻音", errorType: "pronunciation" },
  { key: "u_umlaut", label: "ü (as in 女, 去)", zh: "ü 音", errorType: "pronunciation" },
  { key: "unaspirated", label: "b / d / g sound too breathy", zh: "送气不送气", errorType: "pronunciation" },
  { key: "zh_ch_sh", label: "zh / ch / sh vs j / q / x", zh: "翘舌音", errorType: "pronunciation" },
  { key: "rhythm", label: "Rhythm: every syllable the same length", zh: "节奏", errorType: "fluency" },
  { key: "fast_speech", label: "Too careful: real speech runs words together", zh: "连读", errorType: "fluency" },
  { key: "register_soft", label: "Sounds soft or cutesy for a man", zh: "语气太软", errorType: "register" },
] as const satisfies readonly { key: string; label: string; zh: string; errorType: FeedbackCategory }[];

export type ChecklistKey = (typeof ACCENT_CHECKLIST)[number]["key"];
export const ACCENT_CHECKLIST_KEYS = ACCENT_CHECKLIST.map((c) => c.key) as [ChecklistKey, ...ChecklistKey[]];

export type PulledRating = {
  id: string;
  attemptId: string | null;
  rating: "native" | "bit_off" | "very_off";
  kind: string;
  checklist: string[];
  note: string | null;
  said: string;
  createdAt: string;
};

const MERGED_KEY = "partner.mergedRatingIds";
const RATINGS_KEY = "partner.ratings"; // lite copy for the can-do checklist (cd-accent-2)

/**
 * Pure: apply one rating to the error-log entries it touches. "native" counts as a
 * correct use (moves fixes along); "bit_off" / "very_off" with checklist items log
 * or re-open those errors. Returns the entries to write.
 */
export function applyRating(existing: Map<string, ErrorLogEntry>, r: PulledRating, makeId: () => string = () => newId("err")): ErrorLogEntry[] {
  const out: ErrorLogEntry[] = [];
  const items = ACCENT_CHECKLIST.filter((c) => r.checklist.includes(c.key));
  if (r.rating === "native") {
    // A native-sounding verdict is evidence against every sound she didn't flag.
    for (const e of existing.values()) {
      if (e.status === "fixed" || !ACCENT_CHECKLIST.some((c) => c.key === e.key)) continue;
      const hits = e.hitsSinceLastError + 1;
      out.push({ ...e, hitsSinceLastError: hits, status: hits >= 3 ? "fixed" : "improving" });
    }
    return out;
  }
  for (const c of items) {
    const e = existing.get(c.key);
    const example = (r.said || r.note || c.zh).slice(0, 200);
    out.push(e
      ? { ...e, count: e.count + (r.rating === "very_off" ? 2 : 1), hitsSinceLastError: 0, status: "active", lastSeen: r.createdAt, example, source: "partner" }
      : { id: makeId(), errorType: c.errorType, key: c.key, example, correction: r.note ?? undefined, count: r.rating === "very_off" ? 2 : 1, hitsSinceLastError: 0, lastSeen: r.createdAt, status: "active", source: "partner" });
  }
  return out;
}

/** Merge new ratings into IndexedDB. Returns how many were new. */
export async function mergePartnerRatings(ratings: PulledRating[]): Promise<number> {
  const merged = new Set(await kvGet<string[]>(MERGED_KEY, []));
  const fresh = ratings.filter((r) => !merged.has(r.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (fresh.length === 0) return 0;
  const all = await db().errorLog.toArray();
  const byKey = new Map(all.map((e) => [e.key, e]));
  for (const r of fresh) {
    const changed = applyRating(byKey, r);
    for (const e of changed) byKey.set(e.key, e);
    if (changed.length) await localWrite("errorLog", changed);
    merged.add(r.id);
  }
  await kvSet(MERGED_KEY, [...merged]);
  await kvSet(RATINGS_KEY, ratings.map((r) => ({ rating: r.rating, kind: r.kind, checklist: r.checklist, createdAt: r.createdAt })));
  return fresh.length;
}

export async function storedPartnerRatings() {
  return kvGet<{ rating: PulledRating["rating"]; kind: string; checklist: string[]; createdAt: string }[]>(RATINGS_KEY, []);
}
