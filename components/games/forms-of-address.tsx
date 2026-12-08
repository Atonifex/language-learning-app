"use client";
/** Forms of Address: greet each person with the right title (叔叔好, 陈总, 王师傅…). */
import { useMemo } from "react";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { McqGame, arr, num, str, type GameProps } from "./kit";

type Person = { who?: string; answer?: string; distractors?: string[]; wrong?: string[]; why?: string };

export default function FormsOfAddress({ config, onDone }: GameProps) {
  const people = arr<Person>(config.people).filter((p) => p.who && p.answer);
  const questions = useMemo(() => people.map((p) => {
    const others = [...(p.distractors ?? []), ...(p.wrong ?? [])].slice(0, 3);
    const why = p.why ?? `${p.answer} is the respectful, expected way to address ${p.who}.`;
    return {
      prompt: <span>How do you greet <ZhText text={str(p.who)} size="md" />?</span>,
      zhOptions: true,
      audio: undefined,
      options: [{ label: p.answer!, correct: true, why }, ...others.map((o) => ({ label: o, correct: false, why: `${o} doesn't fit here. ${why}` }))],
      missed: { zh: str(p.who), answer: p.answer, why },
    };
  }), [people]);
  return <McqGame game="forms_of_address" title="Forms of Address" emoji="🙇" questions={questions} seconds={Math.max(20, num(config.timeLimitSec, 20) * Math.max(1, people.length) / 2)} onDone={(r) => { void speak(people[0]?.answer ?? ""); onDone(r); }}
    intro={<p className="text-base text-ink-soft">Titles carry respect. Pick what you’d actually say at the door.</p>} />;
}
