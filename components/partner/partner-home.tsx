"use client";
/**
 * The partner's mobile pages (spec 6.10): record Ivan's most-used sentences, rate his
 * attempts, voice character lines for a story chapter, and the weekly accent check.
 * Labels are bilingual because the partner is a native speaker who may prefer Chinese.
 * Everything she records or writes is visible only to her and Ivan (RLS + storage
 * policies).
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ACCENT_CHECKLIST, type ChecklistKey } from "@/lib/progress/partner-merge";
import { Button, Card, Chip, SectionTitle, haptic } from "@/components/ui/primitives";
import { useUi } from "@/lib/store/ui";
import { RecordButton } from "./record-button";
import { safeId, uploadWav } from "./audio";

type Tab = "record" | "rate" | "lines" | "check";

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as T;
}

async function post(url: string, body: unknown): Promise<void> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(String(r.status));
}

export function PartnerHome({ learnerId, learnerName }: { learnerId: string; learnerName: string }) {
  const [tab, setTab] = useState<Tab>("record");
  const tabs: { id: Tab; label: string; zh: string }[] = [
    { id: "record", label: "Record", zh: "录音" },
    { id: "rate", label: "Rate", zh: "打分" },
    { id: "lines", label: "Lines", zh: "台词" },
    { id: "check", label: "Accent", zh: "口音" },
  ];
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">Partner Mode <span className="zh text-ink-soft">伙伴模式</span></h1>
        <p className="text-ink-soft">Thank you for helping {learnerName}! 你的声音和意见比任何AI都有用。</p>
      </div>
      <nav role="tablist" aria-label="Partner tasks" className="grid grid-cols-4 gap-1 rounded-2xl border border-line bg-canvas p-1">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { haptic(); setTab(t.id); }} className={clsx("min-h-12 rounded-xl text-sm font-semibold", tab === t.id ? "bg-accent text-white" : "text-ink")}>
            {t.label}<br /><span className="zh text-xs">{t.zh}</span>
          </button>
        ))}
      </nav>
      {tab === "record" && <RecordQueue learnerId={learnerId} learnerName={learnerName} />}
      {tab === "rate" && <RateList learnerId={learnerId} kind="attempt" />}
      {tab === "lines" && <Lines learnerId={learnerId} />}
      {tab === "check" && <RateList learnerId={learnerId} kind="accent_check" />}
    </div>
  );
}

// ─── Recording queue ─────────────────────────────────────────────────────────

type QueueData = { queue: { text: string; en?: string; count: number }[]; recorded: { id: string; sentence: string; audioUrl: string | null }[] };

function RecordQueue({ learnerId, learnerName }: { learnerId: string; learnerName: string }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data, isLoading, isError } = useQuery({ queryKey: ["partner", "queue"], queryFn: () => getJson<QueueData>("/api/partner/queue") });
  const [busy, setBusy] = useState<string | null>(null);

  async function save(sentence: string, wav: Blob, notes?: string) {
    setBusy(sentence);
    try {
      const id = safeId("rec");
      const path = `${learnerId}/partner/${id}.wav`;
      await uploadWav(path, wav);
      await post("/api/partner/recordings", { id, sentence, path, notes });
      haptic("good");
      toast("Saved · 已保存", "good");
      await qc.invalidateQueries({ queryKey: ["partner", "queue"] });
    } catch {
      toast("Couldn't save. Check your connection.", "bad");
    } finally {
      setBusy(null);
    }
  }

  if (isLoading) return <Card><p className="text-ink-soft">Loading…</p></Card>;
  if (isError || !data) return <Card><p className="text-ink">Couldn&apos;t load the queue. Pull to refresh or try later.</p></Card>;
  return (
    <div className="space-y-3">
      <p className="text-ink">These are the sentences {learnerName} uses most. Read each one naturally, the way you&apos;d say it to him. 用平时说话的语气读就好。</p>
      {data.queue.length === 0 && <Card><p className="text-ink">Nothing left to record. 全部录完了，谢谢！</p></Card>}
      {data.queue.map((s) => (
        <Card key={s.text} className="space-y-2 p-4">
          <p lang="zh-CN" className="zh text-xl text-ink">{s.text}</p>
          {s.en && <p className="text-sm text-ink-soft">{s.en}</p>}
          <RecordButton busy={busy === s.text} onKeep={(wav) => save(s.text, wav)} />
        </Card>
      ))}
      {data.recorded.length > 0 && (
        <>
          <SectionTitle>Recorded · 已录 ({data.recorded.length})</SectionTitle>
          <ul className="space-y-2">
            {data.recorded.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-paper p-3">
                <p lang="zh-CN" className="zh text-ink">{r.sentence}</p>
                {r.audioUrl && <audio controls preload="none" src={r.audioUrl} className="mt-2 w-full" />}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ─── Rating (attempts and weekly accent check) ───────────────────────────────

type AttemptItem = { id: string; kind: "attempt" | "accent_check"; prompt: string | null; said: string; createdAt: string; audioUrl: string | null };

const RATINGS = [
  { v: "native", label: "Sounds native", zh: "很地道", tone: "good" },
  { v: "bit_off", label: "A bit off", zh: "有点儿怪", tone: "secondary" },
  { v: "very_off", label: "Very off", zh: "很不自然", tone: "bad" },
] as const;

function RateList({ learnerId, kind }: { learnerId: string; kind: AttemptItem["kind"] }) {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["partner", "attempts"], queryFn: () => getJson<{ items: AttemptItem[] }>("/api/partner/attempts") });
  if (isLoading) return <Card><p className="text-ink-soft">Loading…</p></Card>;
  if (isError || !data) return <Card><p className="text-ink">Couldn&apos;t load his attempts. Try again later.</p></Card>;
  const items = data.items.filter((i) => i.kind === kind);
  return (
    <div className="space-y-3">
      {kind === "accent_check" ? (
        <p className="text-ink">Weekly accent check (about 10 minutes): listen to each passage and mark up to <strong>3</strong> things that sound most foreign. 每段最多选三个最不像母语的地方。</p>
      ) : (
        <p className="text-ink">How natural did he sound? Your rating goes straight into his practice plan. 你的评价会直接影响他的练习重点。</p>
      )}
      {items.length === 0 && <Card><p className="text-ink">{kind === "accent_check" ? "No accent-check recordings this week yet." : "Nothing new to rate. 暂时没有新的。"}</p></Card>}
      {items.map((it) => <RateCard key={it.id} item={it} learnerId={learnerId} onDone={() => void refetch()} />)}
    </div>
  );
}

function RateCard({ item, learnerId, onDone }: { item: AttemptItem; learnerId: string; onDone: () => void }) {
  const toast = useUi((s) => s.toast);
  const [rating, setRating] = useState<(typeof RATINGS)[number]["v"] | null>(null);
  const [checks, setChecks] = useState<ChecklistKey[]>([]);
  const [note, setNote] = useState("");
  const [voice, setVoice] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const showChecklist = item.kind === "accent_check" || (rating !== null && rating !== "native");

  async function submit() {
    if (!rating) return;
    setBusy(true);
    try {
      const id = safeId("rate");
      let audioPath: string | undefined;
      if (voice) {
        audioPath = `${learnerId}/partner/notes/${id}.wav`;
        await uploadWav(audioPath, voice);
      }
      await post("/api/partner/rate", { id, attemptId: item.id, rating, kind: item.kind, checklist: checks, note: note.trim() || undefined, audioPath });
      haptic("good");
      toast("Thanks! 谢谢！", "good");
      onDone();
    } catch {
      toast("Couldn't save. Check your connection.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3 p-4">
      {item.prompt && item.prompt !== item.said && <p className="text-sm text-ink-soft">Asked: <span className="zh">{item.prompt}</span></p>}
      <p lang="zh-CN" className="zh text-xl text-ink">{item.said}</p>
      {item.audioUrl ? <audio controls preload="none" src={item.audioUrl} className="w-full" /> : <Chip>Text only: rate the wording · 只看用词</Chip>}
      <div className="grid grid-cols-3 gap-2">
        {RATINGS.map((r) => (
          <button key={r.v} type="button" aria-pressed={rating === r.v} onClick={() => { haptic(); setRating(r.v); }}
            className={clsx("min-h-14 rounded-2xl border px-2 text-sm font-semibold", rating === r.v ? (r.v === "native" ? "border-good bg-good-tint text-good" : r.v === "bit_off" ? "border-warn bg-warn-tint text-warn" : "border-bad bg-bad-tint text-bad") : "border-line bg-paper text-ink")}>
            {r.label}<br /><span className="zh">{r.zh}</span>
          </button>
        ))}
      </div>
      {showChecklist && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">What sounded off? Pick up to 3 · 最多选三个</legend>
          <div className="flex flex-wrap gap-2">
            {ACCENT_CHECKLIST.map((c) => {
              const on = checks.includes(c.key);
              return (
                <button key={c.key} type="button" aria-pressed={on} disabled={!on && checks.length >= 3}
                  onClick={() => setChecks((s) => (on ? s.filter((x) => x !== c.key) : [...s, c.key]))}
                  className={clsx("min-h-11 rounded-full border px-3 text-left text-sm disabled:opacity-50", on ? "border-accent bg-accent-tint font-semibold text-accent-ink" : "border-line bg-paper text-ink")}>
                  <span className="zh">{c.zh}</span> · {c.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <textarea rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} aria-label="Optional note" placeholder="Optional note: how would you say it? 可以写下你会怎么说" className="w-full resize-none rounded-2xl border border-line bg-canvas p-3 text-base text-ink" />
      {voice ? <p className="text-sm text-good">Voice note attached ✓</p> : (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-accent-ink">Add a voice note · 录一段示范</summary>
          <RecordButton keepLabel="Attach" onKeep={(wav) => setVoice(wav)} />
        </details>
      )}
      <Button className="w-full" disabled={!rating || busy} onClick={() => void submit()}>{busy ? "Saving…" : "Send rating · 提交"}</Button>
    </Card>
  );
}

// ─── Character lines ─────────────────────────────────────────────────────────

type LinesIndex = { stories: string[]; story: { slug: string; title: { zh: string; en: string } }; chapters: { id: string; number: number; title: { zh: string; en: string }; lines: number }[] };
type LinesData = { lines: { key: string; speakerName: string; zh: string; en: string; emotion?: string; recorded: boolean }[] };

function Lines({ learnerId }: { learnerId: string }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [story, setStory] = useState("meet-the-family");
  const [chapter, setChapter] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const index = useQuery({ queryKey: ["partner", "lines", story], queryFn: () => getJson<LinesIndex>(`/api/partner/lines?story=${story}`) });
  const lines = useQuery({ queryKey: ["partner", "lines", story, chapter], queryFn: () => getJson<LinesData>(`/api/partner/lines?story=${story}&chapter=${chapter}`), enabled: !!chapter });

  async function save(key: string, zh: string, wav: Blob) {
    setBusy(key);
    try {
      const id = safeId("line");
      const path = `${learnerId}/partner/${id}.wav`;
      await uploadWav(path, wav);
      await post("/api/partner/recordings", { id, sentence: zh, path, notes: `line:${story}/${chapter}/${key}` });
      haptic("good");
      await qc.invalidateQueries({ queryKey: ["partner", "lines", story, chapter] });
    } catch {
      toast("Couldn't save. Check your connection.", "bad");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-ink">Give a character your voice. When he plays this chapter, he&apos;ll hear you instead of the computer voice. 给故事里的角色配音。</p>
      <select aria-label="Story" value={story} onChange={(e) => { setStory(e.target.value); setChapter(null); }} className="min-h-12 w-full rounded-2xl border border-line bg-paper px-3 text-base text-ink">
        {(index.data?.stories ?? [story]).map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {!chapter && (
        <ul className="space-y-2">
          {index.data?.chapters.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setChapter(c.id)} className="flex min-h-14 w-full items-center justify-between rounded-2xl border border-line bg-paper px-4 text-left hover:border-accent">
                <span><span className="zh font-semibold text-ink">{c.number}. {c.title.zh}</span> <span className="text-sm text-ink-soft">{c.title.en}</span></span>
                <Chip>{c.lines} lines</Chip>
              </button>
            </li>
          ))}
          {index.data && index.data.chapters.length === 0 && <Card><p className="text-ink">No lines for female characters in this story yet.</p></Card>}
        </ul>
      )}
      {chapter && (
        <>
          <Button variant="ghost" onClick={() => setChapter(null)}>← Chapters</Button>
          {lines.data?.lines.map((l) => (
            <Card key={l.key} className="space-y-2 p-4">
              <div className="flex items-center gap-2"><Chip tone="blue" className="zh">{l.speakerName.replace("{partnerName}", "你")}</Chip>{l.emotion && <Chip>{l.emotion}</Chip>}{l.recorded && <Chip tone="green">Recorded ✓</Chip>}</div>
              <p lang="zh-CN" className="zh text-xl text-ink">{l.zh}</p>
              <p className="text-sm text-ink-soft">{l.en}</p>
              <RecordButton busy={busy === l.key} keepLabel={l.recorded ? "Replace" : "Save"} onKeep={(wav) => save(l.key, l.zh, wav)} />
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
