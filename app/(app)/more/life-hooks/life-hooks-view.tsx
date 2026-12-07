"use client";
/**
 * Life Hooks UI: create a hook (text or voice + date), which asks the Story Engine
 * for a rehearsal chapter and saves it to db().lifeHooks (synced), then lists
 * upcoming hooks with a link to the story player and past ones waiting for a
 * "how did it go?" debrief in Chinese, which gets Feedback Engine chips like any
 * other line Ivan produces.
 */
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { TurnFeedback } from "@/lib/schemas";
import { db, localWrite, newId, type LifeHook } from "@/lib/local/db";
import { getLearnerModel, getProfile } from "@/lib/local/profile";
import { postJson, ApiError } from "@/lib/client/api";
import { getTurnFeedback } from "@/lib/feedback/client";
import { recordFeedback } from "@/lib/feedback/error-log";
import { localDate, recordDebrief, selectPendingDebriefs, type LifeHookDebrief } from "@/lib/progress/lifehooks";
import { speak } from "@/lib/audio/speak";
import { useUi } from "@/lib/store/ui";
import { Button, Card, Chip, SectionTitle, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { TurnChips } from "@/components/feedback";
import { useDictation } from "@/components/news/dictation";

const Created = z.object({ story: z.record(z.string(), z.unknown()), chapter: z.record(z.string(), z.unknown()), mock: z.boolean().default(false) });

const EXAMPLES = ["周日和她爸妈第一次视频通话", "下周三跟上海的客户吃饭谈合作", "春节去她老家，要给奶奶拜年"];

export function LifeHooksView() {
  const qc = useQueryClient();
  const hooks = useQuery({ queryKey: ["lifehooks"], queryFn: () => db().lifeHooks.toArray() });
  const today = localDate();
  const pending = selectPendingDebriefs(hooks.data ?? [], today);
  const upcoming = (hooks.data ?? []).filter((h) => h.date >= today && h.status !== "debriefed").sort((a, b) => a.date.localeCompare(b.date));
  const done = (hooks.data ?? []).filter((h) => h.status === "debriefed").sort((a, b) => b.date.localeCompare(a.date));
  const refresh = () => qc.invalidateQueries({ queryKey: ["lifehooks"] });

  return (
    <div className="space-y-2">
      {pending.map((d) => <Debrief key={d.hook.id} d={d} onDone={refresh} />)}
      <NewHook onCreated={refresh} />
      {upcoming.length > 0 && <SectionTitle>Coming up</SectionTitle>}
      <ul className="space-y-2">
        {upcoming.map((h) => (
          <li key={h.id}>
            <Card className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <Chip tone="blue">{h.date}</Chip>
                <Chip tone={h.status === "rehearsed" ? "green" : "neutral"}>{h.status === "rehearsed" ? "Rehearsed" : "Ready"}</Chip>
              </div>
              <p lang="zh-CN" className="zh text-lg text-ink">{h.event}</p>
              <Link
                href={`/story/lifehook/${encodeURIComponent(h.id)}`}
                onClick={() => { if (h.status === "planned") void localWrite("lifeHooks", { ...h, status: "rehearsed" as const }); }}
                className="flex min-h-12 items-center justify-center rounded-2xl bg-accent px-5 font-semibold text-white"
              >
                ▶ Rehearse (5 min)
              </Link>
            </Card>
          </li>
        ))}
      </ul>
      {done.length > 0 && (
        <>
          <SectionTitle>Done</SectionTitle>
          <ul className="space-y-2">{done.slice(0, 10).map((h) => <li key={h.id} className="rounded-2xl border border-line bg-paper p-3"><span className="text-sm text-ink-soft">{h.date}</span> <span lang="zh-CN" className="zh text-ink">{h.event}</span></li>)}</ul>
        </>
      )}
    </div>
  );
}

function NewHook({ onCreated }: { onCreated: () => void }) {
  const [event, setEvent] = useState("");
  const [date, setDate] = useState(() => localDate(new Date(Date.now() + 86_400_000)));
  const [busy, setBusy] = useState(false);
  const dict = useDictation();
  const toast = useUi((s) => s.toast);

  async function create() {
    if (event.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const [profile, learner] = await Promise.all([getProfile(), getLearnerModel()]);
      const id = newId("lh").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
      const res = await postJson("/api/lifehook", {
        id, event: event.trim().slice(0, 400), date, partnerName: profile.partnerName,
        learner: { estLevel: learner.estLevel, hskBand: learner.hskBand, weakPoints: learner.weakPoints.slice(0, 12) },
      }, Created);
      // `chapter` holds the signed PlayableStory the story player runs at /story/lifehook/<id>.
      const hook: LifeHook = { id, event: event.trim(), date, status: "planned", chapter: res.story, createdAt: new Date().toISOString() };
      await localWrite("lifeHooks", hook);
      haptic("good");
      toast("Rehearsal chapter ready", "good");
      setEvent("");
      onCreated();
    } catch (err) {
      toast(err instanceof ApiError && err.isBudget ? "Today's AI budget is used up. Try again tomorrow." : err instanceof ApiError && err.isOffline ? "You're offline. Life Hooks need a connection to write the chapter." : "Couldn't write the chapter just now. Try again.", "warn");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <label htmlFor="hook-event" className="block font-semibold text-ink">What&apos;s coming up?</label>
      <textarea id="hook-event" lang="zh-CN" rows={3} maxLength={400} value={event} onChange={(e) => setEvent(e.target.value)} placeholder={EXAMPLES[0]} className="zh w-full resize-none rounded-2xl border border-line bg-canvas p-3 text-lg text-ink" />
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => setEvent(x)} className="zh min-h-11 rounded-full border border-line bg-paper px-3 text-sm text-ink hover:border-accent">{x}</button>)}
      </div>
      <p className="text-sm text-ink-soft">Chinese or English both work.</p>
      {dict.error && <p className="text-sm text-bad">{dict.error}</p>}
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="hook-date" className="block text-sm font-semibold text-ink">When</label>
          <input id="hook-date" type="date" value={date} min={localDate()} onChange={(e) => setDate(e.target.value)} className="min-h-12 w-full rounded-2xl border border-line bg-paper px-3 text-base text-ink" />
        </div>
        {dict.supported && (
          <Button variant={dict.listening ? "bad" : "secondary"} onClick={() => (dict.listening ? dict.stop() : dict.start((t) => setEvent(t)))}>{dict.listening ? "■ Stop" : "🎙️ Say it"}</Button>
        )}
      </div>
      <Button className="w-full" disabled={busy || event.trim().length < 3} onClick={() => void create()}>{busy ? "Writing your chapter…" : "Make a rehearsal chapter"}</Button>
    </Card>
  );
}

function Debrief({ d, onDone }: { d: LifeHookDebrief; onDone: () => void }) {
  const [answer, setAnswer] = useState("");
  const [fb, setFb] = useState<TurnFeedback | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const dict = useDictation();

  async function submit() {
    if (!answer.trim() || busy) return;
    setBusy(true);
    const attempt = await recordDebrief(d.hook, answer.trim());
    try {
      const f = await getTurnFeedback({ context: "free_talk", text: answer.trim().slice(0, 500), situation: d.question.zh, character: "说书人 (the Narrator, friendly)" });
      await recordFeedback(f.items, { level: "turn", data: f, attemptId: attempt.id });
      setFb(f);
      haptic(f.verdict === "green" ? "good" : "tap");
    } catch {
      setFb(null);
    }
    setBusy(false);
  }

  return (
    <Card className="space-y-3 border-gold/40 bg-gold-tint">
      <div className="flex items-start gap-2">
        <span aria-hidden className="text-2xl">📜</span>
        <div className="flex-1">
          <ZhText text={d.question.zh} size="md" />
          <p className="mt-1 text-sm text-ink">{d.question.en}</p>
        </div>
        <button type="button" aria-label="Play" onClick={() => void speak(d.question.zh)} className="min-h-11 min-w-11 rounded-full text-lg hover:bg-paper">🔊</button>
      </div>
      {fb === undefined ? (
        <>
          <textarea lang="zh-CN" rows={3} aria-label="Your answer in Chinese" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="挺顺利的！…" className="zh w-full resize-none rounded-2xl border border-line bg-paper p-3 text-lg text-ink" />
          <div className="flex gap-2">
            {dict.supported && <Button variant={dict.listening ? "bad" : "secondary"} className="flex-1" onClick={() => (dict.listening ? dict.stop() : dict.start((t) => setAnswer(t)))}>{dict.listening ? "■ Stop" : "🎙️ Speak"}</Button>}
            <Button className="flex-1" disabled={!answer.trim() || busy} onClick={() => void submit()}>{busy ? "…" : "Tell the Narrator"}</Button>
          </div>
        </>
      ) : (
        <>
          <div className="rounded-2xl bg-paper p-3"><ZhText text={answer} size="md" /></div>
          {fb ? <TurnChips feedback={fb} /> : <p className="text-sm text-ink">Saved. Feedback isn&apos;t available right now.</p>}
          <Button variant="secondary" className="w-full" onClick={onDone}>Done</Button>
        </>
      )}
    </Card>
  );
}
