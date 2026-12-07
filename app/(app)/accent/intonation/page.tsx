"use client";
/**
 * Intonation (spec 6.7): questions vs statements, sentence-final particles, emotional
 * delivery, and pitch range. After each take we show his overall pitch range in
 * semitones against the item's target band (Mandarin is narrower than excited
 * English) and check the end of the sentence for an English-style question rise.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button, Card } from "@/components/ui/primitives";
import { PracticePanel } from "@/components/accent/practice-panel";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { playModel } from "@/lib/accent/audio";
import { expectedSyllables } from "@/lib/accent/expected";
import { checkIntonation, INTONATION_ITEMS, type IntonationItem } from "@/lib/accent/intonation";
import { RangeMeter } from "@/components/accent/range-meter";

const GROUPS: { title: string; kinds: IntonationItem["kind"][] }[] = [
  { title: "Questions vs statements", kinds: ["question_ma", "echo_question"] },
  { title: "Sentence-final particles", kinds: ["particle", "statement"] },
  { title: "Emotional delivery", kinds: ["emotion"] },
];

export default function IntonationPage() {
  const [voice] = useModelVoice();
  const [sel, setSel] = useState<IntonationItem>(INTONATION_ITEMS[0]!);
  const item = useMemo(() => ({ text: sel.zh, expected: expectedSyllables(sel.zh, sel.pinyin), ref: `accent:intonation:${sel.id}`, drillTarget: "intonation" }), [sel]);

  return (
    <div className="space-y-4">
      <header>
        <Link href="/accent" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Accent Lab</Link>
        <h1 className="text-2xl font-extrabold">Intonation</h1>
        <p className="text-base text-ink-soft">Mandarin tones already use most of the pitch movement. Feeling comes from register, speed and loudness, not big English swoops.</p>
      </header>
      {GROUPS.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-ink-soft">{g.title}</h2>
          <div className="flex flex-wrap gap-2">
            {INTONATION_ITEMS.filter((i) => g.kinds.includes(i.kind)).map((i) => (
              <button key={i.id} lang="zh-CN" onClick={() => setSel(i)}
                className={clsx("zh min-h-11 rounded-full border px-3 text-base", sel.id === i.id ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}>{i.zh}</button>
            ))}
          </div>
        </section>
      ))}
      <Card className="space-y-1">
        <p lang="zh-CN" className="zh text-3xl font-bold">{sel.zh}</p>
        {sel.pinyin && <p className="text-lg text-ink">{sel.pinyin}</p>}
        <p className="text-base text-ink-soft">{sel.en}</p>
        {sel.pair && (
          <Button variant="secondary" size="sm" onClick={() => void playModel(sel.pair!, { voice })}>▶ Statement: <span className="zh">{sel.pair}</span></Button>
        )}
      </Card>
      <PracticePanel
        item={item}
        voice={voice}
        cue={sel.cue}
        renderExtra={(a) => {
          const c = checkIntonation(sel, a.scores.rangeSt, a.contour, a.spans);
          return (
            <Card className="space-y-3">
              <RangeMeter value={a.scores.rangeSt} band={sel.band} />
              <ul className="list-disc space-y-1 pl-5 text-base text-ink">{c.messages.map((m) => <li key={m}>{m}</li>)}</ul>
            </Card>
          );
        }}
      />
    </div>
  );
}
