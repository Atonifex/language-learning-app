"use client";
/**
 * Ivan's side of Partner Mode (spec 6.10): invite his partner with a single-use
 * link, read her ratings (merged into his local error log so the drills pick them
 * up), listen to her recordings, and record the weekly accent check she rates.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { mergePartnerRatings, ACCENT_CHECKLIST, type PulledRating } from "@/lib/progress/partner-merge";
import { Button, Card, Chip, SectionTitle, haptic } from "@/components/ui/primitives";
import { useUi } from "@/lib/store/ui";
import { RecordButton } from "./record-button";
import { uploadWav } from "./audio";
import { passagesForWeek, weekKey } from "./passages";

type InviteData = { invites: { token: string; accepted_by: string | null; created_at: string; expires_at: string }[]; partner: { id: string; display_name: string } | null; hasOpen?: boolean };
type FeedbackData = {
  ratings: (PulledRating & { audioUrl: string | null })[];
  recordings: { id: string; sentence: string; notes: string | null; createdAt: string; audioUrl: string | null }[];
};

const RATING_LABEL = { native: "Sounds native", bit_off: "A bit off", very_off: "Very off" } as const;
const RATING_TONE = { native: "green", bit_off: "amber", very_off: "red" } as const;
const CHECK_LABEL = new Map<string, string>(ACCENT_CHECKLIST.map((c) => [c.key, `${c.zh} · ${c.label}`]));

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as T;
}

export function LearnerPanel({ userId, partnerName }: { userId: string; partnerName: string }) {
  const invites = useQuery({ queryKey: ["partner", "invites"], queryFn: async () => {
      const d = await getJson<InviteData>("/api/partner/invite");
      // Computed here, not in render, so the render stays pure.
      return { ...d, hasOpen: d.invites.some((i) => !i.accepted_by && Date.parse(i.expires_at) > Date.now()) };
    },
  });
  // Pull and merge in one step so the error log is updated whenever he opens this page.
  const feedback = useQuery({
    queryKey: ["partner", "feedback"],
    queryFn: async () => {
      const data = await getJson<FeedbackData>("/api/partner/feedback");
      const merged = await mergePartnerRatings(data.ratings);
      return { ...data, merged };
    },
  });
  const who = invites.data?.partner?.display_name || partnerName || "your partner";

  return (
    <div className="space-y-2">
      <div>
        <h1 className="text-2xl font-extrabold">Partner Mode <span className="zh text-ink-soft">伙伴模式</span></h1>
        <p className="text-ink-soft">A native ear beats any model. {who === "your partner" ? "Your partner" : who} records real sentences, rates your attempts and voices story characters.</p>
      </div>

      <SectionTitle>Partner</SectionTitle>
      <InviteCard data={invites.data} loading={invites.isLoading} onCreated={() => void invites.refetch()} />

      <SectionTitle>Weekly accent check</SectionTitle>
      <AccentCheck userId={userId} who={who} />

      <SectionTitle>Her feedback</SectionTitle>
      {feedback.isLoading && <Card><p className="text-ink-soft">Loading…</p></Card>}
      {feedback.isError && <Card><p className="text-ink">Couldn&apos;t load feedback. Check your connection.</p></Card>}
      {feedback.data && (
        <div className="space-y-2">
          {feedback.data.merged > 0 && <p className="rounded-2xl bg-good-tint p-3 text-good">{feedback.data.merged} new rating{feedback.data.merged === 1 ? "" : "s"} added to your practice plan.</p>}
          {feedback.data.ratings.length === 0 && <Card><p className="text-ink">No ratings yet. Your spoken attempts appear in {who}&apos;s list automatically.</p></Card>}
          {feedback.data.ratings.slice(0, 30).map((r) => (
            <Card key={r.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={RATING_TONE[r.rating]}>{RATING_LABEL[r.rating]}</Chip>
                {r.kind === "accent_check" && <Chip tone="blue">Accent check</Chip>}
              </div>
              {r.said && <p lang="zh-CN" className="zh text-lg text-ink">{r.said}</p>}
              {r.checklist.length > 0 && (
                <ul className="flex flex-wrap gap-2">{r.checklist.map((k) => <li key={k}><Chip>{CHECK_LABEL.get(k) ?? k}</Chip></li>)}</ul>
              )}
              {r.note && <p className="text-ink">&ldquo;{r.note}&rdquo;</p>}
              {r.audioUrl && <audio controls preload="none" src={r.audioUrl} className="w-full" aria-label="Her voice note" />}
            </Card>
          ))}

          <SectionTitle>Her recordings</SectionTitle>
          {feedback.data.recordings.length === 0 && <Card><p className="text-ink">No recordings yet. She sees your 30 most-used sentences in her queue.</p></Card>}
          <ul className="space-y-2">
            {feedback.data.recordings.slice(0, 50).map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-paper p-3">
                <p lang="zh-CN" className="zh text-lg text-ink">{r.sentence}</p>
                {r.notes?.startsWith("line:") && <p className="text-sm text-ink-soft">Story line</p>}
                {r.audioUrl && <audio controls preload="none" src={r.audioUrl} className="mt-2 w-full" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function InviteCard({ data, loading, onCreated }: { data?: InviteData; loading: boolean; onCreated: () => void }) {
  const toast = useUi((s) => s.toast);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const r = await fetch("/api/partner/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { url: string };
      setLink(j.url);
      haptic("good");
      onCreated();
    } catch {
      toast("Couldn't create the invite.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!link) return;
    // Native share sheet on phones (WeChat, Messages); clipboard otherwise.
    if (navigator.share) {
      await navigator.share({ title: "Primer Partner Mode", text: "帮我练中文吧！Open this link to be my Primer partner:", url: link }).catch(() => undefined);
    } else {
      await navigator.clipboard.writeText(link);
      toast("Link copied", "good");
    }
  }

  if (loading) return <Card><p className="text-ink-soft">Loading…</p></Card>;
  async function revoke() {
    // Ending Partner Mode removes all her access at once; ask first.
    if (!window.confirm("Disconnect your partner? She loses access right away. Her past recordings stay with you.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/partner/revoke", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!r.ok) throw new Error(String(r.status));
      toast("Partner disconnected", "good");
      onCreated(); // refetch invites/partner state
    } catch {
      toast("Couldn't disconnect. Try again.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (data?.partner) {
    return (
      <Card className="space-y-3">
        <p className="text-ink"><strong>{data.partner.display_name || "Your partner"}</strong> is connected. She sees your spoken attempts and her queue of your most-used sentences.</p>
        <Button variant="ghost" className="w-full" disabled={busy} onClick={() => void revoke()}>{busy ? "Disconnecting…" : "Disconnect partner"}</Button>
      </Card>
    );
  }
  return (
    <Card className="space-y-3">
      <p className="text-ink">Send her a private link. She signs in with her email (no password), and the link works once, for 7 days.</p>
      {link ? (
        <>
          <p className="break-all rounded-2xl bg-canvas p-3 font-mono text-sm text-ink">{link}</p>
          <Button className="w-full" onClick={() => void share()}>Share link</Button>
        </>
      ) : (
        <Button className="w-full" disabled={busy} onClick={() => void create()}>{busy ? "Creating…" : "Create invite link"}</Button>
      )}
      {data?.hasOpen && !link && (
        <p className="text-sm text-ink-soft">You have an open invite. Creating a new one doesn&apos;t cancel it.</p>
      )}
    </Card>
  );
}

function AccentCheck({ userId, who }: { userId: string; who: string }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const week = weekKey();
  const passages = passagesForWeek(week);
  const status = useQuery({ queryKey: ["partner", "accent", week], queryFn: () => getJson<{ recorded: string[] }>(`/api/partner/accent-check?week=${week}`) });
  const [busy, setBusy] = useState<string | null>(null);
  const done = new Set(status.data?.recorded ?? []);

  async function save(p: (typeof passages)[number], wav: Blob) {
    setBusy(p.id);
    try {
      const path = `${userId}/accent-check/${week}/${p.id}.wav`;
      await uploadWav(path, wav);
      const r = await fetch("/api/partner/accent-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ week, passages: [{ id: p.id, text: p.zh, path }] }) });
      if (!r.ok) throw new Error(String(r.status));
      haptic("good");
      await qc.invalidateQueries({ queryKey: ["partner", "accent", week] });
    } catch {
      toast("Couldn't upload. Check your connection.", "bad");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-ink">Read these 3 passages this week ({done.size}/3 done). {who === "your partner" ? "Your partner" : who} marks the 3 things that sound most foreign in each, and those go straight into your drills.</p>
      {passages.map((p) => (
        <Card key={p.id} className="space-y-2 p-4">
          <div className="flex items-center gap-2"><span className="zh font-semibold text-ink">{p.title}</span>{done.has(p.id) && <Chip tone="green">Sent ✓</Chip>}</div>
          <p lang="zh-CN" className="zh text-xl leading-relaxed text-ink">{p.zh}</p>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-accent-ink">English and what it tests</summary>
            <p className="text-ink">{p.en}</p>
            <p className="text-sm text-ink-soft">Focus: {p.focus}</p>
          </details>
          <RecordButton maxMs={45_000} busy={busy === p.id} keepLabel={done.has(p.id) ? "Replace" : "Send"} onKeep={(wav) => save(p, wav)} />
        </Card>
      ))}
    </div>
  );
}
