"use client";
/**
 * Settings screen (spec 6.11): partner name, voices, pinyin mode, theme (picker hidden until a dark palette exists), retention
 * target, new cards a day, daily minutes, AI spend vs caps with live/mock status,
 * data export, FSRS re-optimize, account and default language. Every change saves
 * to the local profile immediately (and syncs when signed in); there is no Save
 * button to forget.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { Profile } from "@/lib/schemas";
import { getProfile, saveProfile } from "@/lib/local/profile";
import { db } from "@/lib/local/db";
import { useUi } from "@/lib/store/ui";
import { speak } from "@/lib/audio/speak";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { downloadText, exportAllJson, exportFileName, notesCsv, reviewLogsCsv } from "@/lib/export/export";
import { Button, Card, Chip, ProgressBar, SectionTitle } from "@/components/ui/primitives";
import { Field, Segmented } from "./fields";
import { getReoptimizeRequest, MIN_REVIEWS_FOR_OPTIMIZE, requestReoptimize, type ReoptimizeRequest } from "./fsrs";

type Voices = { male: string[]; female: string[] };
type Status = {
  providers: Record<string, string>;
  spend?: { today: number; month: number; dailyCap: number; monthlyCap: number }; // owner only
};

/** "zh-CN-YunxiNeural" → "Yunxi" */
const voiceName = (v: string) => v.replace(/^zh-CN-/, "").replace(/Neural$/, "");

const PROVIDER_LABEL: Record<string, string> = { text: "Claude (text)", realtime: "Live voice", speech: "Azure speech", db: "Cloud sync", images: "Images" };

export function SettingsView({ voices }: { voices: Voices }) {
  const [p, setP] = useState<Profile | null>(null);
  const setPinyin = useUi((s) => s.setPinyinMode);
  const setLang = useUi((s) => s.setLang);
  const toast = useUi((s) => s.toast);
  const nameTimer = useRef<number | undefined>(undefined);

  useEffect(() => { void getProfile().then(setP); }, []);

  async function update(patch: Partial<Profile>) {
    const next = await saveProfile(patch);
    setP(next);
    if (patch.pinyinMode) setPinyin(patch.pinyinMode);
    if (patch.activeLang) setLang(patch.activeLang);
    if (patch.theme) document.documentElement.classList.toggle("dark", patch.theme === "dark");
  }

  if (!p) return <Card><p className="text-ink-soft">Loading your settings…</p></Card>;

  return (
    <div className="space-y-2">
      <SectionTitle>You and your partner</SectionTitle>
      <Card className="divide-y divide-line py-1">
        <Field label="Partner's name" htmlFor="partner-name" hint="Used in stories and by the Narrator. Stays on your phone (and your own cloud account).">
          <input
            id="partner-name"
            lang="zh-CN"
            defaultValue={p.partnerName}
            maxLength={20}
            onChange={(e) => {
              const v = e.target.value.trim();
              window.clearTimeout(nameTimer.current);
              nameTimer.current = window.setTimeout(() => { if (v) void update({ partnerName: v }); }, 500);
            }}
            className="zh min-h-12 w-full rounded-2xl border border-line bg-paper px-4 text-lg text-ink"
          />
        </Field>
        <Field label="Default language">
          <Segmented label="Default language" value={p.activeLang} onChange={(v) => void update({ activeLang: v })} options={[{ value: "zh", label: "中文 Mandarin" }, { value: "es", label: "Español" }]} />
        </Field>
      </Card>

      <SectionTitle>Reading and listening</SectionTitle>
      <Card className="divide-y divide-line py-1">
        <Field label="Pinyin" hint="Tap: pinyin appears when you tap a word. Always: shown above every character. You can still tap any word to define it.">
          <Segmented label="Pinyin" value={p.pinyinMode} onChange={(v) => void update({ pinyinMode: v })} options={[{ value: "off", label: "Off" }, { value: "tap", label: "On tap" }, { value: "always", label: "Always" }]} />
        </Field>
        <Field label="Model voice" htmlFor="voice" hint="The voice that reads model answers and your cards. A male voice is the default so you copy male-typical rhythm and register.">
          <div className="flex gap-2">
            <select
              id="voice"
              value={p.voicePrefs.modelVoice}
              onChange={(e) => void update({ voicePrefs: { ...p.voicePrefs, modelVoice: e.target.value, preferMale: voices.male.includes(e.target.value) } })}
              className="min-h-12 flex-1 rounded-2xl border border-line bg-paper px-3 text-base text-ink"
            >
              <optgroup label="Male">{voices.male.map((v) => <option key={v} value={v}>{voiceName(v)}</option>)}</optgroup>
              <optgroup label="Female">{voices.female.map((v) => <option key={v} value={v}>{voiceName(v)}</option>)}</optgroup>
            </select>
            <Button variant="secondary" onClick={() => void speak("你好，咱们今天聊点儿什么？", { voice: p.voicePrefs.modelVoice, rate: p.voicePrefs.speed })} aria-label="Preview voice">🔊</Button>
          </div>
        </Field>
        <Field label={`Speaking speed: ${p.voicePrefs.speed.toFixed(1)}×`} htmlFor="speed">
          <input id="speed" type="range" min={0.7} max={1.2} step={0.1} value={p.voicePrefs.speed} onChange={(e) => void update({ voicePrefs: { ...p.voicePrefs, speed: Number(e.target.value) } })} className="h-11 w-full accent-[var(--color-accent)]" />
        </Field>
        {/* Theme picker hidden: there is no dark palette yet, and the old Dark option put
            light text on white cards (UX audit). The profile field stays for when it lands. */}
      </Card>

      <SectionTitle>Learning plan</SectionTitle>
      <Card className="divide-y divide-line py-1">
        <Field
          label={`Retention target: ${Math.round(p.targetRetention * 100)}%`}
          htmlFor="retention"
          hint={
            <>
              The share of cards you should still remember when they come back. Higher means more reviews: going from 90% to 95% roughly doubles the daily workload, while 85% saves time but you forget more. 90% is the usual sweet spot.
            </>
          }
        >
          <input id="retention" type="range" min={0.8} max={0.95} step={0.01} value={Math.min(0.95, Math.max(0.8, p.targetRetention))} onChange={(e) => void update({ targetRetention: Number(e.target.value) })} className="h-11 w-full accent-[var(--color-accent)]" />
        </Field>
        <Field label="New cards a day" htmlFor="new-cards" hint="Each new card brings about 10 reviews over the next month. 10 to 20 fits a 15-minute day.">
          <input id="new-cards" type="number" inputMode="numeric" min={0} max={100} value={p.newCardsPerDay} onChange={(e) => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n) && n >= 0 && n <= 100) void update({ newCardsPerDay: n }); }} className="min-h-12 w-28 rounded-2xl border border-line bg-paper px-4 text-lg text-ink" />
        </Field>
        <Field label="Daily minutes" hint="How long the Daily session plans for.">
          <Segmented label="Daily minutes" value={String(p.dailyMinutes)} onChange={(v) => void update({ dailyMinutes: Number(v) })} options={["5", "10", "15", "20", "30"].map((m) => ({ value: m, label: `${m}` }))} />
        </Field>
      </Card>

      <SpendCard />
      <DataCard onToast={toast} />
      <AccountCard />
    </div>
  );
}

function SpendCard() {
  const { data, isError } = useQuery({ queryKey: ["status", "settings"], queryFn: async () => { const r = await fetch("/api/status"); if (!r.ok) throw new Error(); return (await r.json()) as Status; }, staleTime: 30_000 });
  return (
    <>
      <SectionTitle>AI spend and services</SectionTitle>
      <Card className="space-y-4">
        {isError && <p className="text-ink-soft">Can&apos;t reach the server right now (offline?).</p>}
        {data && (
          <>
            {!data.spend && <p className="text-ink">Sign in as the owner to see AI spend.</p>}
            {data.spend && ([["Today", data.spend.today, data.spend.dailyCap], ["This month", data.spend.month, data.spend.monthlyCap]] as const).map(([label, spent, cap]) => (
              <div key={label} className="space-y-1">
                <div className="flex justify-between text-base"><span className="font-semibold text-ink">{label}</span><span className="text-ink">${spent.toFixed(2)} of ${cap.toFixed(2)}</span></div>
                <ProgressBar value={spent} max={cap} label={`${label} AI spend`} />
              </div>
            ))}
            <p className="text-sm text-ink-soft">Past a cap, Primer switches to cached and offline practice and tells you.</p>
            <ul className="flex flex-wrap gap-2">
              {Object.entries(data.providers).map(([k, v]) => (
                <li key={k}><Chip tone={v === "live" ? "green" : v === "off" ? "neutral" : "amber"}>{PROVIDER_LABEL[k] ?? k}: {v}</Chip></li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  );
}

function DataCard({ onToast }: { onToast: (t: string, tone?: "info" | "good" | "warn" | "bad") => void }) {
  const [reopt, setReopt] = useState<ReoptimizeRequest | null>(null);
  const [reviews, setReviews] = useState<number | null>(null);
  useEffect(() => { void getReoptimizeRequest().then(setReopt); void db().reviewLogs.count().then(setReviews); }, []);

  return (
    <>
      <SectionTitle>Your data</SectionTitle>
      <Card className="space-y-3">
        <p className="text-base text-ink">Everything Primer knows about your learning, as files you keep.</p>
        <div className="grid gap-2">
          <Button variant="secondary" onClick={async () => { downloadText(exportFileName("all", "json"), JSON.stringify(await exportAllJson(), null, 2), "application/json"); onToast("Exported all data as JSON", "good"); }}>⬇️ Everything (JSON)</Button>
          <Button variant="secondary" onClick={async () => { downloadText(exportFileName("notes", "csv"), notesCsv(await db().notes.toArray()), "text/csv;charset=utf-8"); onToast("Exported notes as CSV", "good"); }}>⬇️ Notes (CSV)</Button>
          <Button variant="secondary" onClick={async () => { downloadText(exportFileName("reviews", "csv"), reviewLogsCsv(await db().reviewLogs.toArray()), "text/csv;charset=utf-8"); onToast("Exported review history as CSV", "good"); }}>⬇️ Review history (CSV)</Button>
        </div>
        <div className="space-y-2 border-t border-line pt-3">
          <p className="font-semibold text-ink">Re-optimize FSRS</p>
          <p className="text-sm text-ink-soft">
            Fits the spacing algorithm to your own memory using your review history ({reviews ?? "…"} reviews so far; about {MIN_REVIEWS_FOR_OPTIMIZE.toLocaleString()} gives a reliable fit). The optimizer doesn&apos;t run in the browser yet, so this queues the request for a later update to process; until then the standard FSRS-6 parameters are used.
          </p>
          <Button variant="secondary" className="w-full" disabled={reopt?.status === "queued"} onClick={async () => { setReopt(await requestReoptimize()); onToast("Re-optimize request queued", "good"); }}>
            {reopt ? `Queued ${new Date(reopt.requestedAt).toLocaleDateString()}` : "Queue re-optimize"}
          </Button>
        </div>
      </Card>
    </>
  );
}

function AccountCard() {
  const sb = supabaseBrowser();
  const [email, setEmail] = useState<string | null | undefined>(sb ? undefined : null);
  useEffect(() => {
    if (!sb) return;
    void sb.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, [sb]);
  return (
    <>
      <SectionTitle>Account</SectionTitle>
      <Card className="space-y-3">
        {!sb && <p className="text-ink">Cloud sign-in isn&apos;t set up (no Supabase keys). Everything is saved on this phone.</p>}
        {sb && email === undefined && <p className="text-ink-soft">Checking…</p>}
        {sb && email === null && (
          <>
            <p className="text-ink">Not signed in. Sign in to sync across devices and use Partner Mode.</p>
            <Link href="/login?next=/more/settings" className="flex min-h-12 items-center justify-center rounded-2xl bg-accent px-5 font-semibold text-white">Sign in</Link>
          </>
        )}
        {sb && email && (
          <>
            <p className="text-ink">Signed in as <strong>{email}</strong>.</p>
            <Button variant="secondary" className="w-full" onClick={async () => { await sb.auth.signOut(); setEmail(null); }}>Sign out</Button>
          </>
        )}
      </Card>
    </>
  );
}
