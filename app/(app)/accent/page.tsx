"use client";
/**
 * Accent Lab home (spec 6.7): today's suggested 2-minute drill (picked from the error
 * log and learner model), tiles for every Accent Lab tool, the weekly accent trend,
 * and the model-voice setting.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Card, Chip, SectionTitle, Sheet } from "@/components/ui/primitives";
import { TrendChart } from "@/components/accent/trend-chart";
import { VoicePicker } from "@/components/accent/voice-picker";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { accentAttempts, accentErrorLog } from "@/lib/accent/log";
import { pickAccentDrill, type AccentPick } from "@/lib/accent/pick";
import { trendDelta, weeklySeries, type WeekPoint } from "@/lib/accent/score";
import { isMaleVoice, voiceLabel } from "@/lib/accent/voices";
import { getLearnerModel } from "@/lib/local/profile";

const TILES = [
  { href: "/accent/tuner", icon: "📈", title: "Pitch Tuner", text: "Type or pick any sentence, see your pitch over the model's." },
  { href: "/accent/drill", icon: "🎯", title: "Drills", text: "Half thirds, neutral tones, ü, -n/-ng, b/d/g and more." },
  { href: "/accent/shadow", icon: "🗣️", title: "Shadowing", text: "Speak along with male story lines at 3 speeds." },
  { href: "/accent/fast-speech", icon: "⚡", title: "Fast speech", text: "Decode 酱紫, 啥, zěm: how people really talk." },
  { href: "/accent/intonation", icon: "🎚️", title: "Intonation", text: "Questions, particles, emotion and pitch range." },
  { href: "/accent/family", icon: "👂", title: "Family accent", text: "Hear n→l and -eng→-en (listening only)." },
] as const;

export default function AccentHome() {
  const [pick, setPick] = useState<AccentPick | null>(null);
  const [series, setSeries] = useState<WeekPoint[]>([]);
  const [voice, setVoice] = useModelVoice();
  const [voiceOpen, setVoiceOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [log, learner, attempts] = await Promise.all([accentErrorLog(), getLearnerModel(), accentAttempts()]);
      if (!alive) return;
      // Most recent drill id from attempt refs ("accent:<drillId>:<item>").
      const recent = attempts.map((a) => a.ref?.split(":")[1]).filter((x): x is string => Boolean(x?.startsWith("ad-")));
      setPick(pickAccentDrill([...log, ...learner.weakPoints], { recentDrillIds: recent }));
      setSeries(weeklySeries(attempts));
    })().catch(() => setPick(pickAccentDrill([])));
    return () => { alive = false; };
  }, []);

  const delta = trendDelta(series);
  const thisWeek = series[series.length - 1];
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-extrabold">Accent Lab</h1>
        <p className="text-base text-ink-soft">Tones from your pitch, sounds from Azure, one fix at a time.</p>
      </header>

      <Card className="space-y-3 border-accent/30 bg-accent-tint" data-testid="today-drill">
        <p className="text-sm font-bold uppercase tracking-wide text-accent-ink">Today&apos;s 2-minute drill</p>
        {pick ? (
          <>
            <p className="text-xl font-bold text-ink">{pick.title}</p>
            <p className="text-base text-ink">{pick.reason}</p>
            <Link href={pick.href} className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent px-5 font-semibold text-white shadow-sm hover:bg-accent-ink">Start drill</Link>
          </>
        ) : (
          <p className="text-base text-ink">Picking the sound that needs you most…</p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        {TILES.map((t) => (
          <Link key={t.href} href={t.href} className="flex min-h-32 flex-col gap-1 rounded-3xl border border-line bg-paper p-4 shadow-sm transition hover:border-accent active:scale-[0.98]">
            <span aria-hidden className="text-2xl">{t.icon}</span>
            <span className="font-bold text-ink">{t.title}</span>
            <span className="text-base leading-snug text-ink-soft">{t.text}</span>
          </Link>
        ))}
      </div>

      <SectionTitle>Accent score by week</SectionTitle>
      <Card className="space-y-2" data-testid="trend">
        {series.some((p) => p.score !== null) ? (
          <>
            <TrendChart series={series} />
            <p className="text-base text-ink">
              {thisWeek && thisWeek.n > 0 ? `${thisWeek.n} scored attempt${thisWeek.n === 1 ? "" : "s"} this week. ` : "No scored attempts yet this week. "}
              {delta !== null && (delta > 0 ? `Up ${delta} on your last week with practice.` : delta < 0 ? `Down ${-delta}; harder drills pull it down too, so keep going.` : "Holding steady.")}
            </p>
            <p className="text-sm text-ink-soft">Score = tone accuracy from your pitch + Azure pronunciation accuracy (when live).</p>
          </>
        ) : (
          <p className="text-base text-ink">Your weekly accent score appears after your first scored drill.</p>
        )}
      </Card>

      <SectionTitle>Model voice</SectionTitle>
      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="font-bold text-ink">{voiceLabel(voice)}</p>
          <p className="text-sm text-ink-soft">{isMaleVoice(voice) ? "Male voice: the best model for your register." : "Female voice: fine for listening, avoid copying its intonation."}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setVoiceOpen(true)}>Change</Button>
      </Card>
      {!isMaleVoice(voice) && <Chip tone="amber">Tip: switch back to a male voice for shadowing</Chip>}
      <Sheet open={voiceOpen} onClose={() => setVoiceOpen(false)} title="Model voice">
        <VoicePicker value={voice} onChange={(v) => void setVoice(v)} />
      </Sheet>
    </div>
  );
}
