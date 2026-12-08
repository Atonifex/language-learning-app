"use client";
/**
 * "How did it go?" in Chinese, for a Life Hook whose real event has passed (spec 6.11).
 * His answer is saved through M7's recordDebrief (attempt + hook marked debriefed) and
 * gets Feedback Engine chips like any other line he produces (design principle 1).
 */
import { useState } from "react";
import type { TurnFeedback } from "@/lib/schemas";
import { recordDebrief, type LifeHookDebrief } from "@/lib/progress/lifehooks";
import { getTurnFeedback } from "@/lib/feedback/client";
import { recordFeedback } from "@/lib/feedback/error-log";
import { speak } from "@/lib/audio/speak";
import { haptic } from "@/components/ui/primitives";
import { TurnChips } from "@/components/feedback";
import { SpeakInput } from "@/components/story/speak-input";
import { ZhText } from "@/components/zh/zh-text";

export function DebriefCard({ d, onDone }: { d: LifeHookDebrief; onDone: () => void }) {
  const [said, setSaid] = useState<string | null>(null);
  const [fb, setFb] = useState<TurnFeedback | null | undefined>(undefined);
  const [en, setEn] = useState(false);

  async function submit(text: string) {
    setSaid(text);
    const attempt = await recordDebrief(d.hook, text);
    try {
      const f = await getTurnFeedback({ context: "free_talk", text: text.slice(0, 500), situation: d.question.zh, character: "说书人 (the Narrator, friendly)" });
      setFb(f);
      haptic(f.verdict === "red" ? "bad" : "good");
      void recordFeedback(f.items, { level: "turn", data: f, attemptId: attempt.id }).catch(() => undefined);
    } catch {
      setFb(null); // offline: the answer is saved; feedback comes next time he's online
    }
  }

  return (
    <section className="space-y-2 rounded-3xl border border-accent/30 bg-accent-tint p-4 text-ink" data-testid="today-debrief">
      <div className="text-sm font-bold uppercase text-accent-ink">📜 Life Hook · {d.daysAgo <= 1 ? "yesterday" : `${d.daysAgo} days ago`}</div>
      <div className="flex items-start gap-1">
        <div className="flex-1"><ZhText text={d.question.zh} size="md" /></div>
        <button type="button" onClick={() => void speak(d.question.zh, { voice: "zh-CN-YunyeNeural", rate: 0.9 })} className="grid min-h-11 min-w-11 place-items-center rounded-full text-accent-ink hover:bg-paper" aria-label="Hear the question">🔊</button>
      </div>
      {en ? <p className="text-base italic">{d.question.en}</p> : <button type="button" className="min-h-11 text-sm font-semibold text-accent-ink" onClick={() => setEn(true)}>English</button>}
      {said === null ? (
        <SpeakInput onSubmit={(t) => void submit(t)} submitLabel="Tell" compact />
      ) : (
        <div className="space-y-2">
          <div className="rounded-2xl bg-paper p-2"><ZhText text={said} size="md" pinyinMode="off" /></div>
          <TurnChips feedback={fb ?? undefined} loading={fb === undefined} />
          {fb === null && <p className="text-sm">Saved. Feedback will come when you&apos;re back online.</p>}
          <button type="button" onClick={onDone} className="min-h-11 text-base font-semibold text-accent-ink">Thanks, 说书人 ▸</button>
        </div>
      )}
    </section>
  );
}
