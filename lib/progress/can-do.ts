/**
 * Can-do checklist (spec 6.11, content/zh/curriculum/can-do.json). Some statements
 * can be checked automatically from local data; the rest show practice evidence
 * (story chapters that target them) and a manual tick, because only Ivan knows
 * whether he really gave that toast.
 */
import type { CanDo, ErrorLogEntry } from "@/lib/schemas";
import type { Attempt } from "@/lib/local/db";

export type PartnerRatingLite = { rating: "native" | "bit_off" | "very_off"; checklist?: string[]; createdAt: string; kind?: string };

export type CanDoInputs = {
  attempts: Pick<Attempt, "context" | "ref" | "scores" | "createdAt">[];
  errorLog: Pick<ErrorLogEntry, "key" | "status">[];
  partnerRatings: PartnerRatingLite[];
  /** chapter ids Ivan has completed, and which can-do ids each chapter targets */
  completedChapters: string[];
  chapterCanDo: Record<string, string[]>;
  manual: Record<string, boolean>;
};

export type CanDoStatus = {
  id: string;
  met: boolean;
  auto: boolean; // met by computed evidence
  manual: boolean;
  progress: number; // 0..1
  evidence: string;
};

/** Distinct news stories with all 3 questions answered correctly and a discussion turn. */
export function newsStoriesDiscussed(attempts: CanDoInputs["attempts"]): number {
  const byStory = new Map<string, { correct: Set<string>; discussed: boolean }>();
  for (const a of attempts) {
    if (a.context !== "news" || !a.ref) continue;
    const m = a.ref.match(/^news:(.+):(q\d|discuss)$/);
    if (!m) continue;
    const s = byStory.get(m[1]!) ?? { correct: new Set<string>(), discussed: false };
    if (m[2] === "discuss") s.discussed = true;
    else if ((a.scores?.correct ?? 0) >= 1) s.correct.add(m[2]!);
    byStory.set(m[1]!, s);
  }
  return [...byStory.values()].filter((s) => s.correct.size >= 3 && s.discussed).length;
}

function autoCheck(id: string, x: CanDoInputs): { met: boolean; progress: number; evidence: string } | null {
  switch (id) {
    case "cd-media-1": {
      const n = newsStoriesDiscussed(x.attempts);
      return { met: n >= 3, progress: Math.min(1, n / 3), evidence: `${n} of 3 News Desk stories read (all questions right) and discussed with the Narrator.` };
    }
    case "cd-accent-1": {
      const keys = ["half_third", "neutral_tone"];
      const st = keys.map((k) => x.errorLog.find((e) => e.key === k)?.status);
      const fixed = st.filter((s) => s === "fixed").length;
      const improving = st.filter((s) => s === "improving").length;
      return { met: fixed === 2, progress: (fixed + improving * 0.5) / 2, evidence: `Half third tone: ${st[0] ?? "not seen yet"}; neutral tone: ${st[1] ?? "not seen yet"} (from your error log).` };
    }
    case "cd-accent-2": {
      const checks = x.partnerRatings.filter((r) => r.kind === "accent_check").slice(-3);
      const native = checks.filter((r) => r.rating === "native").length;
      return { met: native >= 2, progress: Math.min(1, native / 2), evidence: checks.length ? `Partner rated ${native} of the last ${checks.length} accent-check passages "sounds native".` : "No partner accent check yet. Invite your partner in Partner Mode." };
    }
    default:
      return null;
  }
}

export function canDoStatuses(items: CanDo[], x: CanDoInputs): CanDoStatus[] {
  const done = new Set(x.completedChapters);
  return items.map((c) => {
    const manual = x.manual[c.id] === true;
    const auto = autoCheck(c.id, x);
    if (auto) return { id: c.id, met: auto.met || manual, auto: auto.met, manual, progress: manual ? 1 : auto.progress, evidence: auto.evidence };
    // Practice evidence: completed story chapters that target this can-do.
    const chapters = Object.entries(x.chapterCanDo).filter(([, ids]) => ids.includes(c.id)).map(([ch]) => ch);
    const practised = chapters.filter((ch) => done.has(ch)).length;
    const progress = manual ? 1 : chapters.length ? Math.min(0.9, practised / chapters.length) : 0;
    return {
      id: c.id, met: manual, auto: false, manual, progress,
      evidence: chapters.length ? `Practised in ${practised} of ${chapters.length} story chapters that target it. Tick it when you've done it for real.` : "Tick it when you've done it for real.",
    };
  });
}
