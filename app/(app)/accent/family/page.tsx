"use client";
/**
 * Family-accent listening (spec 6.7): recognition only, never trained for production.
 * Hear a word the way the partner's family says it (n → l, -eng → -en), pick the
 * standard word. Live mode synthesises the accent with Azure SSML phoneme tags via the
 * allowlisted route; mock mode shows the respelled pinyin and plays the browser voice
 * reading a respelling.
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, ProgressBar, haptic } from "@/components/ui/primitives";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { playModel } from "@/lib/accent/audio";
import { familyOptions, FAMILY_ITEMS, featureLabel, type FamilyItem } from "@/lib/accent/family";
import { saveListeningResult } from "@/lib/accent/log";
import { getProfile } from "@/lib/local/profile";

const ROUNDS = 10;

/** Deterministic shuffle (same on server and client, so no hydration mismatch). */
function shuffled(seed: number): FamilyItem[] {
  let x = seed || 1;
  const rnd = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; };
  return [...FAMILY_ITEMS].map((it) => ({ it, k: rnd() })).sort((a, b) => a.k - b.k).map((o) => o.it).slice(0, ROUNDS);
}
const today = () => Math.floor(Date.now() / 86_400_000);

export default function FamilyPage() {
  const [voice] = useModelVoice();
  const [partner, setPartner] = useState("小雨");
  const [round, setRound] = useState(0);
  const order = useMemo(() => shuffled(today() * 31 + round), [round]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [mock, setMock] = useState(false);

  useEffect(() => {
    void getProfile().then((p) => setPartner(p.partnerName)).catch(() => undefined);
  }, []);

  const item = order[i];
  const options = useMemo(() => (item ? familyOptions(item, i) : []), [item, i]);

  const playAccented = async (it: FamilyItem) => {
    const how = await playModel(it.zh, { voice, ssmlRef: `family:${it.id}`, fallbackText: it.respell });
    setMock(how === "browser");
  };

  useEffect(() => {
    if (!item) return;
    void playModel(item.zh, { voice, ssmlRef: `family:${item.id}`, fallbackText: item.respell }).then((how) => setMock(how === "browser"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- auto-play once per round
  }, [i, order]);

  const pick = (k: number) => {
    if (picked !== null || !item) return;
    const ok = options[k]!.correct;
    setPicked(k);
    if (ok) setScore((s) => s + 1);
    haptic(ok ? "good" : "bad");
    void saveListeningResult(`family_${item.features[0]}`, ok, `${item.zh} heard as ${item.accented}`);
  };

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <Link href="/accent" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Accent Lab</Link>
        <h1 className="text-2xl font-extrabold">Family accent</h1>
        <p className="text-base text-ink">
          <span className="zh">{partner}</span>&apos;s family speaks mostly standard Mandarin with two eastern Anhui features: <b>n sounds like l</b> (牛奶 → liúlǎi) and <b>-eng sounds like -en</b> (生日 → shēnrì).
        </p>
        <p className="rounded-2xl bg-warn-tint px-4 py-3 text-base text-warn">Listening only. Keep standard n/l and -eng in your own speech.</p>
      </header>

      {!item ? (
        <Card className="space-y-3 text-center" data-testid="family-done">
          <p className="text-4xl font-extrabold">{score}/{order.length}</p>
          <p className="text-lg">{score >= 8 ? "You'd follow the dinner table. Context does the rest." : "Replay the ones you missed. In real conversation, context tells you 脑子 from 老子."}</p>
          <Button onClick={() => { setRound((r) => r + 1); setI(0); setScore(0); setPicked(null); }}>Another round</Button>
        </Card>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <ProgressBar value={i} max={order.length} label="Quiz progress" />
            <span className="shrink-0 text-sm font-semibold text-ink-soft">{i + 1}/{order.length}</span>
          </div>
          <Card className="space-y-3 text-center">
            <p className="text-lg">You hear an uncle say:</p>
            <Button onClick={() => void playAccented(item)} data-testid="play-accented">▶ Play</Button>
            {(mock || picked !== null) && (
              <p className="text-2xl font-semibold text-ink" data-testid="respelled">“{item.accented}”</p>
            )}
            {mock && picked === null && <p className="text-sm text-ink-soft">Mock mode: the browser voice reads a respelling (<span className="zh">{item.respell}</span>), so tones may be off.</p>}
            <p className="text-base text-ink-soft">Which standard word did he mean?</p>
          </Card>
          <div className="grid grid-cols-2 gap-3">
            {options.map((o, k) => (
              <button key={o.zh} onClick={() => pick(k)} disabled={picked !== null} data-testid={`family-opt-${k}`}
                className={clsx("min-h-20 rounded-3xl border-2 p-2", picked !== null && o.correct ? "border-good bg-good-tint" : picked === k ? "animate-shake border-bad bg-bad-tint" : "border-line bg-paper hover:border-accent")}>
                <span lang="zh-CN" className="zh block text-2xl font-bold text-ink">{o.zh}</span>
                {picked !== null && <span className="block text-sm text-ink">{o.en}</span>}
              </button>
            ))}
          </div>
          {picked !== null && (
            <Card className={clsx("space-y-2", options[picked]!.correct ? "bg-good-tint" : "bg-bad-tint")}>
              <div className="flex flex-wrap gap-2">
                <Chip tone={options[picked]!.correct ? "green" : "red"}>{options[picked]!.correct ? "Got it" : "Not quite"}</Chip>
                {item.features.map((f) => <Chip key={f} tone="blue">{featureLabel(f)}</Chip>)}
              </div>
              <p className="text-base text-ink">
                <span lang="zh-CN" className="zh font-bold">{item.zh}</span> {item.pinyin} ({item.en}) comes out as <b>{item.accented}</b>
                {item.features.includes("n_l") && item.features.includes("eng_en") ? ": both n → l and -eng → -en." : item.features.includes("n_l") ? ": the n is said as l." : ": the -eng loses its ng and sounds like -en."}
                {item.trap && <> It sounds like <span className="zh font-bold">{item.trap.zh}</span> ({item.trap.en}), so lean on context.</>}
              </p>
              {item.context && <p className="text-base text-ink">Typical: <span lang="zh-CN" className="zh">{item.context}</span></p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void playAccented(item)}>▶ Accent</Button>
                <Button variant="secondary" size="sm" onClick={() => void playModel(item.zh, { voice })}>▶ Standard</Button>
                <Button size="sm" className="ml-auto" onClick={() => { setPicked(null); setI((v) => v + 1); }} data-testid="family-next">Next →</Button>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
