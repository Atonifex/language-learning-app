/**
 * pickAccentDrill: chooses today's 2-minute accent micro-drill from what is actually
 * going wrong. The Daily 15 planner calls it, and the Accent home shows the same pick
 * as "today's suggested drill".
 *
 * Inputs can be the learner model's weakPoints (["half_third", "n_ng", …], most
 * important first) and/or error-log entries (keys like "sound:half_third"). Error-log
 * evidence outranks the static weak-point list: active errors count most, "improving"
 * ones less, "fixed" ones barely (a little upkeep so fixes stick). We skip the sets
 * of the last two sessions when there is an alternative and break exact ties by date,
 * so it doesn't get monotonous.
 */
import type { ErrorLogEntry } from "@/lib/schemas";
import { DRILLS, type DrillTarget } from "./drills";

export type AccentPick = {
  drillId: string;
  target: DrillTarget;
  title: string;
  items: number[]; // item indexes, 4 per micro-drill (~2 minutes)
  minutes: number;
  reason: string;
  href: string;
};

const ALIASES: Record<string, DrillTarget> = {
  half3: "half_third", half_third: "half_third", half_third_tone: "half_third",
  third_sandhi: "third_sandhi", "3-3": "third_sandhi", sandhi: "third_sandhi", tone_sandhi: "third_sandhi",
  yi_bu: "yi_bu_sandhi", yi_bu_sandhi: "yi_bu_sandhi",
  neutral: "neutral_tone", neutral_tone: "neutral_tone", rhythm: "neutral_tone",
  u_umlaut: "u_umlaut", "ü": "u_umlaut", umlaut: "u_umlaut", v: "u_umlaut",
  n_ng: "n_ng", ng: "n_ng", nasal: "n_ng", nasals: "n_ng",
  aspiration: "aspiration", unaspirated: "aspiration", bdg: "aspiration",
  e_vowel: "e_vowel", e: "e_vowel",
  apical_i: "apical_i", buzz_i: "apical_i",
  tone2_tone3: "tone2_tone3", tone2_3: "tone2_tone3", t2_t3: "tone2_tone3",
  intonation: "intonation", pitch_range: "intonation", particles: "intonation",
};

/** Map an error-log key or weak-point string ("sound:half_third", "tone:n_ng") to a drill target. */
export function toTarget(key: string): DrillTarget | null {
  const k = key.toLowerCase().trim();
  const tail = k.includes(":") ? k.slice(k.lastIndexOf(":") + 1) : k;
  return ALIASES[tail] ?? ALIASES[k] ?? null;
}

function isEntry(x: string | ErrorLogEntry): x is ErrorLogEntry {
  return typeof x === "object" && x !== null && "key" in x;
}

/** Deterministic day number so the item rotation changes daily but is stable within a day. */
function dayIndex(d: Date): number {
  return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000);
}

/** How many recent sessions' drills to avoid repeating. */
export const RECENT_WINDOW = 2;

export function pickAccentDrill(
  weakPoints: ReadonlyArray<string | ErrorLogEntry>,
  opts: { recentDrillIds?: string[]; now?: Date; items?: number } = {},
): AccentPick {
  const weights = new Map<DrillTarget, number>();
  const add = (t: DrillTarget | null, w: number) => { if (t) weights.set(t, (weights.get(t) ?? 0) + w); };
  const strings = weakPoints.filter((w): w is string => typeof w === "string");
  strings.forEach((w, i) => add(toTarget(w), Math.max(0.5, 2 - i * 0.25))); // earlier = more important
  for (const e of weakPoints.filter(isEntry)) {
    const status = e.status === "active" ? 3 : e.status === "improving" ? 1.2 : 0.2;
    add(toTarget(e.key), status * Math.min(5, 1 + e.count / 2));
  }
  // Nothing known yet: half thirds are the single biggest accent win for him (spec).
  if (weights.size === 0) weights.set("half_third", 1);

  const ranked = [...weights.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // Skip the drills of the last RECENT_WINDOW sessions while there is an alternative, so
  // the focus sounds rotate (half thirds, then neutral tone, then -n/-ng…) instead of
  // the top one every single day. Recent history includes drills that were planned but
  // not recorded (no mic), so a silent week still varies.
  const day = dayIndex(opts.now ?? new Date());
  const recent = new Set(opts.recentDrillIds?.slice(0, RECENT_WINDOW) ?? []);
  const idOf = (t: DrillTarget) => DRILLS.find((d) => d.target === t)?.id ?? "";
  const fresh = ranked.filter(([t]) => !recent.has(idOf(t)));
  const pool = fresh.length ? fresh : ranked;
  // Exact ties rotate by date (deterministic: same pick all day, a different one tomorrow).
  const ties = pool.filter(([, w]) => w === pool[0]![1]);
  const choice = ties[day % ties.length]!;
  const drill = DRILLS.find((d) => d.target === choice[0]) ?? DRILLS[0]!;

  const n = Math.min(opts.items ?? 4, drill.items.length);
  const start = (day * n) % drill.items.length;
  const items = Array.from({ length: n }, (_, k) => (start + k) % drill.items.length);
  const fromLog = weakPoints.some((w) => isEntry(w) && toTarget(w.key) === drill.target);
  return {
    drillId: drill.id,
    target: drill.target,
    title: drill.title,
    items,
    minutes: 2,
    reason: fromLog ? `${drill.title} keeps coming up in your recent feedback.` : `${drill.title} is one of your focus sounds.`,
    href: `/accent/drill/${drill.id}?items=${items.join(",")}`,
  };
}
