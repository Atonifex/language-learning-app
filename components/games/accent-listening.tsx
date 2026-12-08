"use client";
/**
 * Accent Listening: the partner's family has a light eastern-Anhui accent (n/l merged,
 * -eng heard as -en). Live: Azure speaks the word with the heard syllables through an
 * SSML phoneme tag (/api/story/accent-audio). Mock: the heard syllables are shown as
 * text with a note, since the browser voice can't do accents.
 */
import { useEffect, useMemo, useState } from "react";
import { ZhText } from "@/components/zh/zh-text";
import { Chip } from "@/components/ui/primitives";
import { heardSyllables } from "@/lib/story/accent";
import { McqGame, arr, shuffle, str, type GameProps } from "./kit";
import { accentWhy } from "./logic";

type Line = { heard: string; meant: string };
const VOICE: Record<string, string> = { grandma: "zh-CN-XiaoruiNeural", mom: "zh-CN-XiaohanNeural", dad: "zh-CN-YunzeNeural" };

let current: HTMLAudioElement | null = null;
async function playAccent(l: Line, voice: string): Promise<"live" | "mock"> {
  const syl = heardSyllables(l.heard);
  if (!syl) return "mock";
  try {
    const res = await fetch(`/api/story/accent-audio?${new URLSearchParams({ zh: l.meant.replace(/[^\p{Script=Han}]/gu, ""), heard: syl, voice })}`);
    if (res.status !== 200) return "mock";
    const url = URL.createObjectURL(await res.blob());
    current?.pause();
    current = new Audio(url);
    await current.play().catch(() => undefined);
    return "live";
  } catch {
    return "mock";
  }
}

export default function AccentListening({ config, onDone }: GameProps) {
  const lines = arr<Partial<Line>>(config.lines).filter((l) => l.heard && l.meant) as Line[];
  const speaker = str(config.speaker);
  const voice = VOICE[speaker] ?? "zh-CN-XiaoruiNeural";
  const [mode, setMode] = useState<"live" | "mock" | "unknown">("unknown");
  useEffect(() => { if (lines[0]) void playAccent(lines[0], voice).then(setMode); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const questions = useMemo(() => lines.map((l) => {
    const why = `「${l.heard}」 is ${l.meant}: ${heardSyllables(l.heard) ? accentWhy(l.meant, heardSyllables(l.heard)!) : "a regional word to recognise."}`;
    return {
      prompt: <span>What did they mean? {mode !== "live" && <span className="mt-1 block font-mono text-2xl text-accent-ink">“{l.heard}”</span>}</span>,
      audio: () => void playAccent(l, voice),
      zhOptions: true,
      options: [l, ...shuffle(lines.filter((x) => x.meant !== l.meant)).slice(0, 3)].map((o) => ({ label: o.meant, correct: o.meant === l.meant, why })),
      missed: { zh: l.meant, given: l.heard, why },
    };
  }), [lines.length, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  return <McqGame key={mode} game="accent_listening" title={config.boss ? "Accent Boss" : "Accent Listening"} emoji={config.boss ? "👵" : "👂"} questions={questions} seconds={80} onDone={onDone}
    intro={<div className="space-y-1">
      {mode === "mock" && <Chip tone="amber">Mock audio: the accented syllables are shown as text (live mode plays them with Azure)</Chip>}
      {str(config.note) && <p className="text-base text-ink-soft">{str(config.note)}</p>}
      <p className="text-base text-ink-soft">Local ears: n and l swap, -eng sounds like -en. <ZhText text="听懂了吗？" size="sm" /></p>
    </div>} />;
}
