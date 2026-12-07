"use client";
/**
 * Fast-speech decoder library (spec 6.7): careful vs natural pairs with audio for
 * both, plus a hide-and-reveal game (hear the fast form, pick what was meant).
 * Items not yet approved by the curriculum auditor carry an "unverified" chip.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, haptic } from "@/components/ui/primitives";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { playModel } from "@/lib/accent/audio";
import { CAREFUL_RATE, FAST_ITEMS, fastOptions, NATURAL_RATE, NATURAL_SAPI } from "@/lib/accent/fast-speech";
import { saveListeningResult } from "@/lib/accent/log";
import type { FastSpeechItem } from "@/lib/schemas";

function playNatural(item: FastSpeechItem, voice: string) {
  // Where the natural form is a standard syllable sequence, an SSML override says it
  // exactly; otherwise the natural written form at a faster rate.
  return NATURAL_SAPI[item.id]
    ? playModel(item.natural, { voice, ssmlRef: `fast:${item.id}`, rate: NATURAL_RATE })
    : playModel(item.natural, { voice, rate: NATURAL_RATE });
}

function playCareful(item: FastSpeechItem, voice: string) {
  return playModel(item.careful, { voice, rate: CAREFUL_RATE });
}

export default function FastSpeechPage() {
  const [voice] = useModelVoice();
  const [tab, setTab] = useState<"game" | "library">("game");
  return (
    <div className="space-y-4">
      <header>
        <Link href="/accent" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Accent Lab</Link>
        <h1 className="text-2xl font-extrabold">Fast speech</h1>
        <p className="text-base text-ink-soft">How words shrink in real conversation. Learn to hear these; you don&apos;t need to say them.</p>
      </header>
      <div role="tablist" className="flex rounded-2xl border border-line bg-canvas p-1">
        {([["game", "Decode game"], ["library", "Library"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={clsx("min-h-11 flex-1 rounded-xl text-base font-bold", tab === k ? "bg-accent text-white" : "text-ink-soft")}>{label}</button>
        ))}
      </div>
      {tab === "game" ? <DecodeGame voice={voice} /> : <Library voice={voice} />}
    </div>
  );
}

function ItemDetail({ item, voice }: { item: FastSpeechItem; voice: string }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="neutral">{item.register}</Chip>
        {!item.verified && <Chip tone="amber" data-testid="unverified">unverified</Chip>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => void playCareful(item, voice)} className="min-h-20 rounded-2xl border border-line bg-paper p-3 text-left hover:border-accent">
          <span className="block text-sm font-semibold text-ink-soft">Careful ▶</span>
          <span lang="zh-CN" className="zh block text-2xl font-bold text-ink">{item.careful}</span>
          <span className="block text-base text-ink">{item.carefulPinyin}</span>
        </button>
        <button onClick={() => void playNatural(item, voice)} className="min-h-20 rounded-2xl border border-accent/40 bg-accent-tint p-3 text-left hover:border-accent">
          <span className="block text-sm font-semibold text-accent-ink">Natural ▶</span>
          <span lang="zh-CN" className="zh block text-2xl font-bold text-ink">{item.natural}</span>
          <span className="block text-base text-ink">{item.naturalRomanization}</span>
        </button>
      </div>
      <p className="text-base text-ink"><span className="font-semibold">{item.en}.</span> {item.notes}</p>
    </div>
  );
}

function Library({ voice }: { voice: string }) {
  return (
    <ul className="space-y-3">
      {FAST_ITEMS.map((item) => (
        <li key={item.id}><Card><ItemDetail item={item} voice={voice} /></Card></li>
      ))}
    </ul>
  );
}

/** Deterministic daily shuffle: identical on server and client (no hydration mismatch). */
function dailyOrder(round: number) {
  let x = Math.floor(Date.now() / 86_400_000) * 31 + round + 1;
  const rnd = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; };
  return FAST_ITEMS.map((it) => ({ it, k: rnd() })).sort((a, b) => a.k - b.k).map((o) => o.it).slice(0, 10);
}

function DecodeGame({ voice }: { voice: string }) {
  // Each round = one item; "Play again" reshuffles.
  const [round, setRound] = useState(0);
  const order = useMemo(() => dailyOrder(round), [round]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const item = order[i];
  if (!item) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-4xl font-extrabold">{score}/{order.length}</p>
        <p className="text-lg">{score >= 8 ? "Your ear is tuned to fast speech." : "Replay the library items you missed; these come up constantly in real conversations."}</p>
        <Button onClick={() => { setRound((r) => r + 1); setI(0); setScore(0); setPicked(null); }}>Play again</Button>
      </Card>
    );
  }
  const options = fastOptions(item, i);
  const pick = (id: string) => {
    if (picked) return;
    const ok = id === item.id;
    setPicked(id);
    if (ok) setScore((s) => s + 1);
    haptic(ok ? "good" : "bad");
    void saveListeningResult("fast_speech", ok, `${item.careful} → ${item.naturalRomanization}`);
  };
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-ink-soft">Round {i + 1} of {order.length}</p>
      <Card className="space-y-3 text-center">
        <p className="text-lg">Listen to the fast version. What did they say?</p>
        <div className="flex justify-center gap-2">
          <Button onClick={() => void playNatural(item, voice)} data-testid="play-natural">▶ Fast</Button>
          <Button variant="secondary" onClick={() => void playModel(item.natural, { voice, rate: 0.9 })}>🐢 Slower</Button>
        </div>
        {!picked && <p className="text-base text-ink-soft">Text hidden until you answer.</p>}
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {options.map((o) => (
          <button key={o.id} onClick={() => pick(o.id)} disabled={!!picked}
            className={clsx("zh min-h-16 rounded-3xl border-2 text-2xl font-bold", picked && o.correct ? "border-good bg-good-tint text-ink" : picked === o.id ? "animate-shake border-bad bg-bad-tint text-ink" : "border-line bg-paper text-ink hover:border-accent")}>
            {o.label}
          </button>
        ))}
      </div>
      {picked && (
        <Card className={clsx("space-y-3", picked === item.id ? "bg-good-tint" : "bg-bad-tint")}>
          <Chip tone={picked === item.id ? "green" : "red"}>{picked === item.id ? "Decoded" : "Not quite"}</Chip>
          <ItemDetail item={item} voice={voice} />
          <Button className="w-full" onClick={() => { setPicked(null); setI((v) => v + 1); }}>Next →</Button>
        </Card>
      )}
    </div>
  );
}
