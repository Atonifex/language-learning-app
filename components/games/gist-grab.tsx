"use client";
/** Gist Grab: hear a 30-second clip (text hidden), answer three questions, then see the transcript. */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { McqGame, arr, shuffle, str, type GameProps } from "./kit";

export default function GistGrab({ config, onDone, dial }: GameProps) {
  const clip = str(config.clip);
  const qs = arr<{ q?: string; options?: string[]; answer?: string }>(config.questions).filter((q) => q.q && q.options?.length && q.answer);
  const [heard, setHeard] = useState(false);
  const play = () => { setHeard(true); void speak(clip, { rate: dial?.rate ?? 0.95 }); };
  const questions = useMemo(() => qs.map((q) => ({
    prompt: <ZhText text={q.q!} size="md" />,
    zhOptions: true,
    options: shuffle(q.options!).map((o) => ({ label: o, correct: o === q.answer, why: `The clip says: ${q.answer}` })),
    missed: { zh: q.q!, answer: q.answer, why: `Listen again for 「${q.answer}」.` },
  })), [qs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!heard) {
    return (
      <div className="space-y-3 rounded-3xl border border-line bg-paper p-4">
        <div className="text-lg font-extrabold">🎧 Gist Grab</div>
        <p className="text-base text-ink-soft">Listen once (twice if you must), then answer {qs.length} questions. The text stays hidden until the end.</p>
        <Button className="w-full" size="lg" onClick={play}>▶ Play the clip</Button>
      </div>
    );
  }
  return <McqGame game="gist_grab" title="Gist Grab" emoji="🎧" questions={questions} seconds={75} onDone={onDone}
    intro={<Button variant="secondary" size="sm" onClick={play}>🔊 Replay clip</Button>}
  />;
}
