"use client";
/** Slang Decode: what does this internet / street / Sichuanese word mean? */
import { useMemo } from "react";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { McqGame, arr, shuffle, str, type GameProps } from "./kit";

type Item = { slang: string; meaning: string; pinyin?: string };

export default function SlangDecode({ config, onDone }: GameProps) {
  const fromItems = arr<{ slang?: string; meaning?: string }>(config.items).filter((i) => i.slang && i.meaning).map((i) => ({ slang: i.slang!, meaning: i.meaning! }));
  const fromTerms = arr<{ zh?: string; en?: string; pinyin?: string }>(config.terms).filter((i) => i.zh && i.en).map((i) => ({ slang: i.zh!, meaning: i.en!, pinyin: i.pinyin }));
  const items: Item[] = useMemo(() => [...fromItems, ...fromTerms], [config.items, config.terms]); // eslint-disable-line react-hooks/exhaustive-deps -- derived from config only
  const note = str(config.note);
  const questions = useMemo(() => items.map((it) => ({
    prompt: <span className="text-3xl"><ZhText text={it.slang} size="xl" /></span>,
    audio: () => void speak(it.slang),
    options: [it, ...shuffle(items.filter((x) => x.slang !== it.slang)).slice(0, 3)].map((o) => ({ label: o.meaning, correct: o.slang === it.slang, why: `${it.slang}${it.pinyin ? ` (${it.pinyin})` : ""} = ${it.meaning}` })),
    missed: { zh: it.slang, en: it.meaning, pinyin: it.pinyin, why: `${it.slang} = ${it.meaning}` },
  })), [items]);
  return <McqGame game="slang_decode" title="Slang Decode" emoji="🕶️" questions={questions} seconds={70} onDone={onDone}
    intro={note ? <p className="rounded-2xl bg-gold-tint p-3 text-base text-ink">{note}</p> : <p className="text-base text-ink-soft">Recognise it first; use it later, when it fits.</p>} />;
}
