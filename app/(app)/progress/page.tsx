/**
 * Progress (spec 6.11). The server part gathers static content the dashboard needs
 * (story titles and chapter counts, pattern names, the can-do list and which story
 * chapters target each can-do); the client part reads Ivan's data from IndexedDB.
 */
import Link from "next/link";
import canDoJson from "@/content/zh/curriculum/can-do.json";
import { CanDo } from "@/lib/schemas";
import { getPatterns, listSummaries, loadBible, zhSlugs } from "@/server/story/content";
import { ProgressView } from "@/components/progress/progress-view";

async function chapterCanDoMap(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const slug of await zhSlugs()) {
    try {
      const bible = await loadBible(slug);
      for (const ch of bible.acts.flatMap((a) => a.chapters)) if (ch.targets.canDo.length) out[ch.id] = ch.targets.canDo;
    } catch {
      // A bible that fails validation just contributes no evidence.
    }
  }
  return out;
}

export default async function ProgressPage() {
  const [summaries, patterns, chapterCanDo] = await Promise.all([
    listSummaries("zh").catch(() => []),
    getPatterns().catch(() => new Map()),
    chapterCanDoMap(),
  ]);
  const canDo = CanDo.array().parse(canDoJson);
  const patternLabels = Object.fromEntries([...patterns.entries()].map(([id, p]) => [id, p.pattern as string]));
  return (
    <div className="space-y-4">
      <Link href="/more" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink">← More</Link>
      <h1 className="text-2xl font-extrabold">Progress <span className="zh text-ink-soft">进步</span></h1>
      <ProgressView
        stories={summaries.map((s) => ({ slug: s.slug, title: `${s.title.zh} · ${s.title.en}`, chapterCount: s.chapterCount }))}
        patternLabels={patternLabels}
        canDo={canDo}
        chapterCanDo={chapterCanDo}
      />
    </div>
  );
}
