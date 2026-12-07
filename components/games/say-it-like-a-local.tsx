"use client";
/** Say It Like a Local: pick the most natural reply of three (textbook, natural, too slangy) and see why. */
import { useMemo } from "react";
import { McqGame, arr, str, type GameProps } from "./kit";

type Opt = { zh?: string; kind?: string; why?: string };
const LABEL: Record<string, string> = { textbook: "📘 textbook", natural: "✅ natural", too_slangy: "🤪 too slangy" };

export default function SayItLikeALocal({ config, onDone }: GameProps) {
  const options = arr<Opt>(config.options).filter((o) => o.zh);
  const prompt = str(config.prompt, "Pick the most natural line.");
  const natural = options.find((o) => o.kind === "natural");
  const questions = useMemo(() => [{
    prompt: <span>{prompt}</span>,
    zhOptions: true,
    options: options.map((o) => ({ label: o.zh!, correct: o.kind === "natural", why: `${LABEL[o.kind ?? ""] ?? ""}: ${o.why ?? ""}`, sub: LABEL[o.kind ?? ""] })),
    missed: { zh: natural?.zh ?? "", why: natural?.why },
  }], [prompt, options.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return <McqGame game="say_it_like_a_local" title="Say It Like a Local" emoji="🗣️" questions={questions} seconds={45} onDone={onDone} />;
}
