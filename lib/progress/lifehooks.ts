/**
 * Life Hook follow-ups (spec 6.11): after the real event's date has passed, the
 * Narrator asks, in Chinese, how it went. The Today screen calls
 * `pendingLifeHookDebriefs()` and shows the first one; answering it records an
 * attempt and marks the hook "debriefed" so it is asked only once.
 */
import { db, localWrite, newId, type Attempt, type LifeHook } from "@/lib/local/db";

export type LifeHookDebrief = {
  hook: LifeHook;
  /** The Narrator's question in Chinese, with an English gloss. */
  question: { zh: string; en: string };
  daysAgo: number;
};

/** Local calendar date (the device's timezone) as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Short version of the event for the question ("和她爸妈视频" rather than a paragraph). */
function shortEvent(event: string): string {
  const first = event.split(/[。！？.!?\n]/)[0]?.trim() ?? event;
  return [...first].slice(0, 30).join("") + ([...first].length > 30 ? "…" : "");
}

export function debriefQuestion(hook: Pick<LifeHook, "event">, daysAgo: number): LifeHookDebrief["question"] {
  const ev = shortEvent(hook.event);
  const when = daysAgo <= 1 ? "昨天" : daysAgo <= 6 ? "前几天" : "之前";
  return {
    zh: `${when}你跟我说的「${ev}」，怎么样了？顺利吗？跟我说说吧。`,
    en: `How did "${ev}" go? Did it go smoothly? Tell me about it.`,
  };
}

/** Pure selection: hooks whose date is before today and that haven't been debriefed. */
export function selectPendingDebriefs(hooks: LifeHook[], today: string): LifeHookDebrief[] {
  return hooks
    .filter((h) => h.status !== "debriefed" && /^\d{4}-\d{2}-\d{2}$/.test(h.date) && h.date < today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((hook) => {
      const daysAgo = daysBetween(hook.date, today);
      return { hook, daysAgo, question: debriefQuestion(hook, daysAgo) };
    });
}

/** Life Hooks waiting for a "how did it go?" (newest event first). */
export async function pendingLifeHookDebriefs(now = new Date()): Promise<LifeHookDebrief[]> {
  return selectPendingDebriefs(await db().lifeHooks.toArray(), localDate(now));
}

/** Save Ivan's answer as an attempt (so it gets feedback like any production) and close the hook. */
export async function recordDebrief(hook: LifeHook, answer: string): Promise<Attempt> {
  const q = debriefQuestion(hook, 1);
  const attempt: Attempt = { id: newId("att"), context: "free_talk", prompt: q.zh, responseText: answer, ref: `lifehook:${hook.id}`, createdAt: new Date().toISOString() };
  await localWrite("attempts", attempt);
  await localWrite("lifeHooks", { ...hook, status: "debriefed" as const });
  return attempt;
}
